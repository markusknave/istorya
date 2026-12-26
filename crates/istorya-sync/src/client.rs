use crate::error::{Result, SyncError};
use crate::protocol::{
    ApiError, PairRequest, PairResponse, PairingOffer, PushResponse, RemoteProject,
};
use istorya_core::sync::ProjectManifest;
use reqwest::{Client, StatusCode};
use sha2::Digest;
use std::time::Duration;

pub fn server_url(offer: &PairingOffer) -> String {
    let host = if offer.host.contains(':') && !offer.host.starts_with('[') {
        format!("[{}]", offer.host)
    } else {
        offer.host.clone()
    };
    format!("https://{host}:{}", offer.port)
}

fn http_client(ca_pem: &str) -> Result<Client> {
    let mut roots = rustls::RootCertStore::empty();
    for certificate in rustls_pemfile::certs(&mut ca_pem.as_bytes()) {
        let certificate = certificate
            .map_err(|error| SyncError::Protocol(format!("invalid host certificate: {error}")))?;
        roots
            .add(certificate)
            .map_err(|error| SyncError::Protocol(format!("invalid host certificate: {error}")))?;
    }
    if roots.is_empty() {
        return Err(SyncError::Protocol("host certificate is missing".into()));
    }
    let tls = rustls::ClientConfig::builder()
        .with_root_certificates(roots)
        .with_no_client_auth();
    Client::builder()
        .use_preconfigured_tls(tls)
        .timeout(Duration::from_secs(30))
        .build()
        .map_err(|error| SyncError::Http(format!("{error:?}")))
}

async fn api_error(response: reqwest::Response) -> SyncError {
    let status = response.status();
    match response.json::<ApiError>().await {
        Ok(error) => SyncError::Api(Box::new(error)),
        Err(_) => SyncError::Http(format!("sync host returned HTTP {status}")),
    }
}

pub async fn pair(
    offer: &PairingOffer,
    device_id: &str,
    device_name: &str,
) -> Result<PairResponse> {
    if offer.version != crate::protocol::PAIRING_VERSION {
        return Err(SyncError::Protocol(
            "pairing payload uses an unsupported version".into(),
        ));
    }
    let fingerprint = hex::encode(sha2::Sha256::digest(offer.ca_pem.as_bytes()));
    if !fingerprint.eq_ignore_ascii_case(&offer.fingerprint) {
        return Err(SyncError::Protocol(
            "pairing certificate fingerprint does not match".into(),
        ));
    }
    let client = http_client(&offer.ca_pem)?;
    let request = PairRequest {
        token: offer.token.clone(),
        device_id: device_id.to_string(),
        device_name: device_name.to_string(),
    };
    let response = client
        .post(format!("{}/pair", server_url(offer)))
        .json(&request)
        .send()
        .await
        .map_err(|error| SyncError::Http(format!("{error:?}")))?;
    if !response.status().is_success() {
        return Err(api_error(response).await);
    }
    response
        .json::<PairResponse>()
        .await
        .map_err(|error| SyncError::Http(format!("{error:?}")))
}

#[derive(Debug, Clone)]
pub struct SyncClient {
    client: Client,
    base_url: String,
    token: String,
}

impl SyncClient {
    pub fn new(server_url: &str, ca_pem: &str, token: &str) -> Result<Self> {
        Ok(Self {
            client: http_client(ca_pem)?,
            base_url: server_url.trim_end_matches('/').to_string(),
            token: token.to_string(),
        })
    }

    fn request(&self, method: reqwest::Method, path: &str) -> reqwest::RequestBuilder {
        self.client
            .request(method, format!("{}{path}", self.base_url))
            .bearer_auth(&self.token)
    }

    pub async fn projects(&self) -> Result<Vec<RemoteProject>> {
        let response = self
            .request(reqwest::Method::GET, "/projects")
            .send()
            .await
            .map_err(|error| SyncError::Http(format!("{error:?}")))?;
        if !response.status().is_success() {
            return Err(api_error(response).await);
        }
        response
            .json()
            .await
            .map_err(|error| SyncError::Http(format!("{error:?}")))
    }

    pub async fn manifest(&self, project_id: &str) -> Result<ProjectManifest> {
        let response = self
            .request(
                reqwest::Method::GET,
                &format!("/projects/{project_id}/manifest"),
            )
            .send()
            .await
            .map_err(|error| SyncError::Http(format!("{error:?}")))?;
        if !response.status().is_success() {
            return Err(api_error(response).await);
        }
        response
            .json()
            .await
            .map_err(|error| SyncError::Http(format!("{error:?}")))
    }

    pub async fn bundle(&self, project_id: &str) -> Result<Vec<u8>> {
        let response = self
            .request(
                reqwest::Method::GET,
                &format!("/projects/{project_id}/bundle"),
            )
            .send()
            .await
            .map_err(|error| SyncError::Http(format!("{error:?}")))?;
        if !response.status().is_success() {
            return Err(api_error(response).await);
        }
        response
            .bytes()
            .await
            .map(|bytes| bytes.to_vec())
            .map_err(|error| SyncError::Http(format!("{error:?}")))
    }

    pub async fn create_project(&self, project_id: &str, bundle: Vec<u8>) -> Result<PushResponse> {
        let response = self
            .request(
                reqwest::Method::POST,
                &format!("/projects?project_id={project_id}"),
            )
            .body(bundle)
            .send()
            .await
            .map_err(|error| SyncError::Http(format!("{error:?}")))?;
        if !response.status().is_success() {
            return Err(api_error(response).await);
        }
        response
            .json()
            .await
            .map_err(|error| SyncError::Http(format!("{error:?}")))
    }

    pub async fn push(
        &self,
        project_id: &str,
        base_revision: &str,
        bundle: Vec<u8>,
    ) -> Result<PushResponse> {
        let response = self
            .request(
                reqwest::Method::POST,
                &format!("/projects/{project_id}/bundle?base_revision={base_revision}"),
            )
            .body(bundle)
            .send()
            .await
            .map_err(|error| SyncError::Http(format!("{error:?}")))?;
        if response.status() == StatusCode::CONFLICT {
            return Err(api_error(response).await);
        }
        if !response.status().is_success() {
            return Err(api_error(response).await);
        }
        response
            .json()
            .await
            .map_err(|error| SyncError::Http(format!("{error:?}")))
    }
}

pub async fn pair_from_payload(
    payload: &str,
    device_id: &str,
    device_name: &str,
) -> Result<PairResponse> {
    let offer: PairingOffer = serde_json::from_str(payload)?;
    pair(&offer, device_id, device_name).await
}
