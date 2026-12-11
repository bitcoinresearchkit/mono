mod api;
pub(crate) mod client;
mod tree;
pub(crate) mod types;

use std::{collections::BTreeSet, fmt::Write, io, path::Path};

use super::write_if_changed;
use crate::{Endpoint, IndexSetPattern, TypeSchemas, model::Model};

pub(crate) fn generate_python_client(
    model: &Model,
    shape_names: &[String],
    accessors: &[IndexSetPattern],
    undefined_types: &BTreeSet<String>,
    endpoints: &[Endpoint],
    schemas: &TypeSchemas,
    output_path: &Path,
) -> io::Result<()> {
    let mut output = String::new();

    writeln!(output, "# Auto-generated Bitview Python client").unwrap();
    writeln!(output, "# Do not edit manually\n").unwrap();
    writeln!(output, "from __future__ import annotations").unwrap();
    writeln!(output, "from dataclasses import dataclass, fields").unwrap();
    writeln!(output, "from functools import cached_property").unwrap();
    writeln!(
        output,
        "from typing import TypeVar, Generic, Any, Callable, Dict, Optional, List, Iterator, Literal, TypedDict, Union, Protocol, Tuple, TYPE_CHECKING"
    )
    .unwrap();
    writeln!(
        output,
        "from http.client import HTTPException, HTTPSConnection, HTTPConnection"
    )
    .unwrap();
    writeln!(
        output,
        "from urllib.parse import quote, urlencode, urlparse"
    )
    .unwrap();
    writeln!(output, "from time import monotonic").unwrap();
    writeln!(
        output,
        "from datetime import date, datetime, timedelta, timezone"
    )
    .unwrap();
    writeln!(output, "import gzip").unwrap();
    writeln!(output, "import json").unwrap();
    writeln!(output, "import re").unwrap();
    writeln!(output, "import warnings\n").unwrap();
    writeln!(output, "if TYPE_CHECKING:").unwrap();
    writeln!(
        output,
        "    import pandas as pd  # type: ignore[import-not-found]"
    )
    .unwrap();
    writeln!(
        output,
        "    import polars as pl  # type: ignore[import-not-found]\n"
    )
    .unwrap();
    writeln!(output, "T = TypeVar('T')\n").unwrap();

    types::generate_type_definitions(&mut output, schemas);
    client::generate_runtime(&mut output);
    client::generate_index_accessors(&mut output, accessors);
    tree::generate_tree(&mut output, model, shape_names, accessors, undefined_types);
    api::generate_main_client(&mut output, endpoints);

    output.truncate(output.trim_end().len());
    output.push('\n');
    write_if_changed(output_path, &output)
}
