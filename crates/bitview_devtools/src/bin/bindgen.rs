use std::{
    collections::BTreeMap,
    env,
    error::Error,
    fs,
    path::Path,
    process::{Command, ExitCode},
};

use aide::axum::ApiRouter;
use bitview_bindgen::{ClientOutputPaths, fill_site_pages, generate_clients};
use bitview_devtools::{import, workspace_root};
use bitview_plugin_pools::MEMBERS;
use bitview_query::SeriesRegistry;
use bitview_server::{ApiRoutes, MCP_DESCRIPTION, finish_openapi};
use serde_json::{json, to_string, to_string_pretty};

#[cfg(unix)]
use std::os::unix::process::CommandExt;
#[cfg(not(unix))]
use std::process::exit;

/// The JavaScript package manifest: hand-written, only its version is generated.
const PACKAGE_JSON: &str = "modules/bitview-client/package.json";
const SUPPORT_PAGE: &str = "website/support/index.html";
/// Hand-written site pages with blocks bindgen fills.
const SITE_PAGES: &[&str] = &[SUPPORT_PAGE];

/// Which pools' blocks count under another pool, and from which heights, for the Miners page.
const TEMPLATE_MEMBERS: &str = "website/miners/members.js";

/// The MCP server's logo, which the Claude Code plugin carries as its icon.
const MCP_LOGO: &str = "crates/bitview_server/mcp/logo.png";
const PLUGIN_ICON: &str = "plugins/bitview/.claude-plugin/icon.png";

/// Every generated file, relative to the workspace root (and to the check's output root).
const GENERATED_OUTPUTS: &[&str] = &[
    "crates/bitview_server/mcp/server.json",
    "crates/bitview_client/src/generated.rs",
    "crates/bitview_cli/src/generated.rs",
    "modules/bitview-client/core.js",
    "modules/bitview-client/index.js",
    PACKAGE_JSON,
    SUPPORT_PAGE,
    TEMPLATE_MEMBERS,
    "packages/bitview_client/bitview_client/__init__.py",
    "website/llms.txt",
    "website/llms-full.txt",
    "website/.well-known/agent-skills/index.json",
    "website/.well-known/agent-skills/bitview/SKILL.md",
    "website/.well-known/agent-skills/bitview/references/endpoints.md",
    "website/.well-known/agent-skills/bitview/references/series.md",
    "plugins/bitview/.claude-plugin/plugin.json",
    PLUGIN_ICON,
    "plugins/bitview/skills/bitview/SKILL.md",
    "plugins/bitview/skills/bitview/references/endpoints.md",
    "plugins/bitview/skills/bitview/references/series.md",
    "crates/bitview_server/mcp/manifest.json",
];

type Result<T> = std::result::Result<T, Box<dyn Error + Send + Sync>>;

#[derive(Clone, Copy)]
enum OutputScope {
    All,
    Rust,
}

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(error) => {
            eprintln!("Error: {error}");
            ExitCode::FAILURE
        }
    }
}

fn run() -> Result<()> {
    let args = env::args().skip(1).collect::<Vec<_>>();
    match args.as_slice() {
        [] => generate(false, OutputScope::All),
        [arg] if arg == "--check" => generate(true, OutputScope::All),
        [arg] if arg == "--rust" => generate(false, OutputScope::Rust),
        [scope, check] if scope == "--rust" && check == "--check" => {
            generate(true, OutputScope::Rust)
        }
        [arg, daemon_args @ ..] if arg == "--run" => {
            // Drop generation's plugin state before starting the daemon.
            generate(false, OutputScope::All)?;
            let daemon_args = match daemon_args {
                [separator, args @ ..] if separator == "--" => args,
                args => args,
            };
            let mut command = Command::new(env::var_os("CARGO").unwrap_or_else(|| "cargo".into()));
            command
                .args(["run", "-p", "bitviewd", "--bin", "bitviewd", "--"])
                .args(daemon_args);
            #[cfg(unix)]
            {
                Err(command.exec().into())
            }
            #[cfg(not(unix))]
            {
                exit(command.status()?.code().unwrap_or(1));
            }
        }
        _ => Err(
            "usage: cargo bindgen [-- --check | -- --rust [--check] | -- --run [-- daemon arguments]]"
                .into(),
        ),
    }
}

fn generate(check: bool, scope: OutputScope) -> Result<()> {
    let imported = import()?;
    let registry = SeriesRegistry::build(&imported.plugins);

    let (_, openapi) = finish_openapi(ApiRouter::new().add_api_routes());

    let workspace_root = workspace_root();

    let output_root = if check {
        let root = imported.dir.join("generated");
        // Generation only updates these committed files, so the check starts from them.
        for path in [PACKAGE_JSON].iter().chain(SITE_PAGES) {
            let copy = root.join(path);
            fs::create_dir_all(copy.parent().unwrap())?;
            fs::copy(workspace_root.join(path), copy)?;
        }
        root
    } else {
        workspace_root.to_path_buf()
    };
    let output_paths = output_paths(&output_root, scope);

    generate_clients(registry.catalog(), &to_string(&openapi)?, &output_paths)?;
    if matches!(scope, OutputScope::All) {
        fill_site_pages(&SITE_PAGES.iter().map(|path| output_root.join(path)).collect::<Vec<_>>())?;
        generate_registry_manifest(&output_root)?;
        generate_template_members(&output_root)?;
        let icon = output_root.join(PLUGIN_ICON);
        let logo = fs::read(workspace_root.join(MCP_LOGO))?;
        if fs::read(&icon).ok().as_deref() != Some(logo.as_slice()) {
            fs::write(icon, logo)?;
        }
    }

    if check {
        verify_outputs(&output_root, workspace_root, scope)?;
    }

    eprintln!(
        "{}",
        if check {
            "Generated outputs are current"
        } else {
            "Done"
        }
    );

    Ok(())
}

fn output_paths(root: &Path, scope: OutputScope) -> ClientOutputPaths {
    let paths = ClientOutputPaths::new()
        .rust(root.join("crates/bitview_client/src/generated.rs"))
        .cli(root.join("crates/bitview_cli/src/generated.rs"));
    if matches!(scope, OutputScope::Rust) {
        return paths;
    }
    paths
        .javascript(root.join("modules/bitview-client/index.js"))
        .python(root.join("packages/bitview_client/bitview_client/__init__.py"))
        .llm(root.join("website"))
        .plugin(root.join("plugins/bitview"))
        .llm_manifest(root.join("crates/bitview_server/mcp/manifest.json"))
}

fn generate_registry_manifest(root: &Path) -> Result<()> {
    let path = root.join("crates/bitview_server/mcp/server.json");
    fs::create_dir_all(path.parent().unwrap())?;
    let mut contents = to_string_pretty(&json!({
        "$schema": "https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json",
        "name": "io.github.bitcoinresearchkit/bitview",
        "title": "Bitview",
        "description": MCP_DESCRIPTION,
        "version": env!("CARGO_PKG_VERSION"),
        "websiteUrl": "https://bitview.space/mcp",
        "icons": [{
            "src": "https://bitview.space/mcp/logo.png",
            "mimeType": "image/png",
            "sizes": ["512x512"]
        }],
        "repository": {
            "url": env!("CARGO_PKG_REPOSITORY"),
            "source": "github",
            "id": "824866280",
            "subfolder": "crates/bitview_server"
        },
        "remotes": [{
            "type": "streamable-http",
            "url": "https://bitview.space/mcp"
        }]
    }))?;
    contents.push('\n');

    if fs::read_to_string(&path).ok().as_deref() != Some(&contents) {
        fs::write(path, contents)?;
    }

    Ok(())
}

fn generate_template_members(root: &Path) -> Result<()> {
    let mut builders = BTreeMap::<String, BTreeMap<String, Vec<usize>>>::new();
    for member in &MEMBERS {
        let heights = [member.heights.start].into_iter().chain(member.end()).collect();
        let members = builders.entry(member.builder.to_string()).or_default();
        // The page holds one stretch of heights a pool.
        if members.insert(member.pool.to_string(), heights).is_some() {
            return Err(format!("{} is twice in the template groups", member.pool).into());
        }
    }
    let path = root.join(TEMPLATE_MEMBERS);
    fs::create_dir_all(path.parent().unwrap())?;
    fs::write(
        path,
        format!(
            "// @ts-check\n\
             // Generated by bitview_devtools (cargo bindgen) from the server's table, crates/bitview_plugin_pools/src/template_groups.rs.\n\
             /** @type {{Record<string, Record<string, [from: number, to?: number]>>}} Under each builder, each pool counted with it, from a height to before another. */\n\
             export const MEMBERS = {};\n",
            to_string(&builders)?
        ),
    )?;
    Ok(())
}

fn verify_outputs(generated_root: &Path, workspace_root: &Path, scope: OutputScope) -> Result<()> {
    let stale: Vec<&str> = GENERATED_OUTPUTS
        .iter()
        .copied()
        .filter(|path| matches!(scope, OutputScope::All) || path.ends_with(".rs"))
        .filter(|path| {
            let generated = fs::read(generated_root.join(path));
            let committed = fs::read(workspace_root.join(path));
            !matches!((generated, committed), (Ok(left), Ok(right)) if left == right)
        })
        .collect();
    if !stale.is_empty() {
        return Err(format!(
            "generated outputs are stale:\n{}\nrun `cargo bindgen`",
            stale.join("\n")
        )
        .into());
    }
    Ok(())
}
