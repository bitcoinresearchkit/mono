use super::HttpOperation;

/// A tool by its name and title, and the API route it calls.
#[derive(Debug)]
pub struct Operation {
    pub name: String,
    pub title: String,
    pub http: HttpOperation,
}
