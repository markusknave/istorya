export interface BookExportOptions {
  title?: string;
  titlePage?: boolean;
  includeToc?: boolean;
  author?: string;
  header?: string;
  footer?: string;
  pageSize?: 'letter' | 'a4' | 'a5' | '6x9';
  bleed?: boolean;
}
