use crate::protocol::ApiError;

#[derive(Debug, thiserror::Error)]
pub enum SyncError {
    #[error("{0}")]
    Core(#[from] istorya_core::error::IstoryaError),
    #[error("{0}")]
    Io(#[from] std::io::Error),
    #[error("{0}")]
    Json(#[from] serde_json::Error),
    #[error("{0}")]
    Http(String),
    #[error("{0}")]
    Protocol(String),
    #[error("{}", .0.message)]
    Api(Box<ApiError>),
    #[error("this device is not paired")]
    NotPaired,
}

pub type Result<T, E = SyncError> = std::result::Result<T, E>;
