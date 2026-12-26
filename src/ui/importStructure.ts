export interface ImportedTextFile {
  name: string;
  title: string;
  markdown: string;
}

export interface ProposedScene {
  title: string;
  content: string;
}

export interface ProposedChapter {
  title: string;
  content: string;
  scenes: ProposedScene[];
}

export interface ImportStructureProposal {
  chapters: ProposedChapter[];
  notes: string[];
  metadata: Array<{ key: string; value: string }>;
}

const NOTES_HEADING = /^(notes?|author notes|notes and metadata)$/i;

function normalizeContent(lines: string[]): string {
  return lines.join('\n').replace(/^\n+/, '');
}

function parseFrontMatter(lines: string[]): {
  metadata: Array<{ key: string; value: string }>;
  body: string[];
} {
  if (lines[0]?.trim() !== '---') {
    return { metadata: [], body: lines };
  }
  const end = lines.findIndex((line, index) => index > 0 && line.trim() === '---');
  if (end < 0) {
    return { metadata: [], body: lines };
  }
  const metadata: Array<{ key: string; value: string }> = [];
  for (const line of lines.slice(1, end)) {
    const match = /^([A-Za-z][\w-]*)\s*:\s*(.*)$/.exec(line.trim());
    if (!match) {
      continue;
    }
    const value = (match[2] ?? '').trim().replace(/^['"]|['"]$/g, '');
    if (value !== '') {
      metadata.push({ key: match[1] ?? '', value });
    }
  }
  return { metadata, body: lines.slice(end + 1) };
}

export function buildImportRefinePrompt(proposal: ImportStructureProposal): string {
  return [
    'Review this proposed manuscript structure and return a cleaner one.',
    'Return only JSON in the form {"chapters":[{"title":"...","content":"...","scenes":[{"title":"...","content":"..."}]}]}.',
    'Keep all manuscript text in content or scene content. Do not merge chapters away unless the input has duplicate titles.',
    '',
    JSON.stringify({ chapters: proposal.chapters }),
  ].join('\n');
}

function readField(value: unknown, key: string): unknown {
  if (value === null || typeof value !== 'object' || !(key in value)) {
    return undefined;
  }
  return Reflect.get(value, key);
}

function proposalTextLength(proposal: ImportStructureProposal): number {
  return proposal.chapters
    .reduce(
      (total, chapter) =>
        total +
        chapter.content.replace(/\s+/g, '').length +
        chapter.scenes.reduce(
          (sceneTotal, scene) =>
            sceneTotal + scene.content.replace(/\s+/g, '').length,
          0,
        ),
      0,
    );
}

export function applyAiStructureProposal(
  current: ImportStructureProposal,
  response: string,
): ImportStructureProposal {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(response)?.[1];
  const candidate = fenced ?? response;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start < 0 || end <= start) {
    throw new Error('The local AI response was not a valid JSON structure proposal.');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate.slice(start, end + 1));
  } catch {
    throw new Error('The local AI response was not a valid JSON structure proposal.');
  }
  const rawChapters = readField(parsed, 'chapters');
  if (!Array.isArray(rawChapters) || rawChapters.length === 0) {
    throw new Error('The local AI response proposed no chapters.');
  }
  const chapters: ProposedChapter[] = rawChapters.map((raw) => {
    const rawTitle = readField(raw, 'title');
    const title = typeof rawTitle === 'string' ? rawTitle.trim() : '';
    if (title === '') {
      throw new Error('The local AI response contained a chapter without a title.');
    }
    const rawContent = readField(raw, 'content');
    const content = typeof rawContent === 'string' ? rawContent : '';
    const rawScenes = readField(raw, 'scenes');
    const scenes = Array.isArray(rawScenes) ? rawScenes : [];
    return {
      title: title.slice(0, 300),
      content,
      scenes: scenes.map((rawScene) => {
        const rawSceneTitle = readField(rawScene, 'title');
        const sceneTitle =
          typeof rawSceneTitle === 'string' ? rawSceneTitle.trim() : '';
        if (sceneTitle === '') {
          throw new Error('The local AI response contained a scene without a title.');
        }
        const rawSceneContent = readField(rawScene, 'content');
        return {
          title: sceneTitle.slice(0, 300),
          content: typeof rawSceneContent === 'string' ? rawSceneContent : '',
        };
      }),
    };
  });
  const next: ImportStructureProposal = {
    chapters,
    notes: current.notes,
    metadata: current.metadata,
  };
  const original = proposalTextLength(current);
  if (original > 0 && proposalTextLength(next) < original * 0.8) {
    throw new Error(
      'The local AI response dropped too much imported text; the original proposal was kept.',
    );
  }
  return next;
}

export function proposeImportStructure(
  files: ImportedTextFile[],
): ImportStructureProposal {
  const chapters: ProposedChapter[] = [];
  const notes: string[] = [];
  const metadata: Array<{ key: string; value: string }> = [];

  for (const file of files) {
    const { metadata: fileMetadata, body } = parseFrontMatter(
      file.markdown.replace(/\r\n/g, '\n').split('\n'),
    );
    for (const item of fileMetadata) {
      if (!metadata.some((existing) => existing.key === item.key)) {
        metadata.push(item);
      }
    }

    let currentChapter: ProposedChapter | null = null;
    let currentScene: ProposedScene | null = null;
    let chapterLines: string[] = [];
    let sceneLines: string[] = [];
    let notesLines: string[] = [];
    let inNotes = false;
    let producedHeadingChapters = false;

    const flushScene = () => {
      if (currentScene) {
        const content = normalizeContent(sceneLines);
        if (content !== '') {
          currentScene.content = content;
        }
        sceneLines = [];
      }
    };
    const flushChapter = () => {
      flushScene();
      if (currentChapter) {
        currentChapter.content = normalizeContent(chapterLines);
        if (
          currentChapter.title !== '' ||
          currentChapter.content !== '' ||
          currentChapter.scenes.length > 0
        ) {
          chapters.push(currentChapter);
        }
        chapterLines = [];
      }
    };
    const flushNotes = () => {
      const content = normalizeContent(notesLines);
      if (content !== '') {
        notes.push(content);
      }
      notesLines = [];
    };

    for (const line of body) {
      const heading = /^(#{1,6})\s+(.*)$/.exec(line);
      if (heading) {
        const level = heading[1]?.length ?? 1;
        const title = (heading[2] ?? '').trim();
        if (level <= 2 && NOTES_HEADING.test(title)) {
          flushChapter();
          currentChapter = null;
          currentScene = null;
          inNotes = true;
          continue;
        }
        if (level <= 2) {
          if (inNotes) {
            flushNotes();
            inNotes = false;
          }
          flushChapter();
          producedHeadingChapters = true;
          currentChapter = { title, content: '', scenes: [] };
          continue;
        }
        if (level === 3) {
          if (inNotes) {
            flushNotes();
            inNotes = false;
          }
          if (!currentChapter) {
            currentChapter = {
              title: file.title,
              content: '',
              scenes: [],
            };
          }
          flushScene();
          currentScene = { title, content: '' };
          currentChapter.scenes.push(currentScene);
          continue;
        }
      }
      if (inNotes) {
        notesLines.push(line);
      } else if (currentScene) {
        sceneLines.push(line);
      } else if (currentChapter) {
        chapterLines.push(line);
      } else if (line.trim() !== '') {
        currentChapter = {
          title: file.title,
          content: '',
          scenes: [],
        };
        chapterLines.push(line);
      }
    }

    if (inNotes) {
      flushNotes();
    }
    flushChapter();
    if (!producedHeadingChapters && currentChapter === null) {
      const content = normalizeContent(
        body.filter((line) => line.trim() !== '' || false),
      );
      const hasChapter = chapters.some(
        (chapter) => chapter.title === file.title && chapter.content === content,
      );
      if (content !== '' && !hasChapter) {
        chapters.push({ title: file.title, content, scenes: [] });
      } else if (content === '' && chapters.length === 0) {
        chapters.push({ title: file.title, content: '', scenes: [] });
      }
    }
  }

  if (chapters.length === 0 && files.length > 0) {
    chapters.push({ title: files[0]?.title ?? 'Imported', content: '', scenes: [] });
  }

  return { chapters, notes, metadata };
}
