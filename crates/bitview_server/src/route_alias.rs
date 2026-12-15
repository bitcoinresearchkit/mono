//! A renamed route answers at its released path for good: the same request to its current path,
//! the same answer, plus `Link: <current>; rel="canonical"`, as a series alias does. The module
//! owning a route declares its aliases beside it; `app` answers each module's table in one call,
//! over every router (API, site and MCP), so every layer of the current path runs once.

use axum::{
    Router,
    extract::Request,
    http::Uri,
    routing::any,
};
use tower::ServiceExt;

use crate::canonical_url::{canonical, linked};

/// A route's released path and the path that answers it now. Paths, not templates: no renamed
/// route has had a parameter.
pub struct RouteAlias {
    pub earlier: &'static str,
    pub current: &'static str,
}

/// `router` with each alias's earlier path answered by `router` at its current one, the query
/// kept. Routing stops the start on an earlier path that is a route or two aliases sharing one.
pub fn answer(router: Router, aliases: &[RouteAlias]) -> Router {
    aliases.iter().fold(router.clone(), |routes, &RouteAlias { earlier, current }| {
        let router = router.clone();
        routes.route(
            earlier,
            any(move |mut request: Request| {
                let target = match request.uri().query() {
                    Some(query) => format!("{current}?{query}"),
                    None => current.to_owned(),
                };
                *request.uri_mut() =
                    Uri::try_from(&target).expect("a path with the query it came with is a URI");
                let link = canonical(&target);
                let response = router.clone().oneshot(request);
                async move { linked(response.await.unwrap_or_else(|never| match never {}), Some(link)) }
            }),
        )
    })
}
