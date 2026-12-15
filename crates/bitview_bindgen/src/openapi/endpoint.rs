use crate::{
    Ty,
    openapi::{Parameter, RequestBody, ResponseKind},
};
use serde_json::Value;

#[derive(Debug, Clone)]
pub struct Endpoint {
    /// Uppercase (`GET`, `POST`).
    pub(crate) method: String,
    /// Path template (e.g., "/blocks/{hash}")
    pub(crate) path: String,
    /// Operation ID (e.g., "get_block"), naming every generated method, command and tool
    pub(crate) operation_id: String,
    /// The operation's topic: its first tag, one of the document's.
    pub(crate) tag: String,
    pub(crate) summary: Option<String>,
    pub(crate) description: Option<String>,
    /// In path order.
    pub(crate) path_params: Vec<Parameter>,
    pub(crate) query_params: Vec<Parameter>,
    pub(crate) request_body: Option<RequestBody>,
    /// Body kind for the 200 response.
    pub(crate) response_kind: ResponseKind,
    /// A 204, an answer without content, reads as null. Parsed as whether the route declares one
    /// (a GET of JSON only); [`client_methods`] keeps it on that route's `_or_null` or `_or_none`
    /// method alone.
    pub(crate) no_content: bool,
    /// Raw JSON schema for the application/json 200 response, when present.
    pub(crate) json_response_schema: Option<Value>,
    pub(crate) deprecated: bool,
    /// `x-mcp-ignore: true`: no MCP tool.
    pub(crate) mcp_ignored: bool,
    /// The 200 response offers `text/csv`.
    pub(crate) supports_csv: bool,
}

impl Endpoint {
    /// Non-deprecated `GET` and `POST` operations get client methods.
    pub(crate) fn should_generate(&self) -> bool {
        !self.deprecated && (self.method == "GET" || self.method == "POST")
    }

    pub(crate) fn returns_json(&self) -> bool {
        matches!(self.response_kind, ResponseKind::Json(_))
    }

    pub(crate) fn returns_binary(&self) -> bool {
        matches!(self.response_kind, ResponseKind::Binary)
    }
}

/// The operations each client has a method for: every generated one as released, failing on a 204,
/// and beside one that answers 204 its `{id}_or_{nothing}`, which reads that answer as null;
/// `nothing` is the client language's word for it (`null`, `none`).
pub(crate) fn client_methods(endpoints: &[Endpoint], nothing: &str) -> Vec<Endpoint> {
    let mut methods = Vec::new();
    let noted = |endpoint: &Endpoint, note: &str| match &endpoint.description {
        Some(description) => Some(format!("{description}\n\n{note}")),
        None => Some(note.to_owned()),
    };
    for endpoint in endpoints.iter().filter(|endpoint| endpoint.should_generate()) {
        if !endpoint.no_content {
            methods.push(endpoint.clone());
            continue;
        }
        let ResponseKind::Json(ty) = &endpoint.response_kind else {
            unreachable!("a 204 beside a body that isn't JSON stops the parse");
        };
        methods.push(Endpoint {
            description: noted(
                endpoint,
                &format!(
                    "A 204 (no content) fails; the same name ending in \"or {nothing}\" reads it as null."
                ),
            ),
            no_content: false,
            ..endpoint.clone()
        });
        methods.push(Endpoint {
            operation_id: format!("{}_or_{nothing}", endpoint.operation_id),
            description: noted(endpoint, "A 204 (no content) reads as null."),
            response_kind: ResponseKind::Json(Ty::Nullable(Box::new(ty.clone()))),
            ..endpoint.clone()
        });
    }
    methods
}
