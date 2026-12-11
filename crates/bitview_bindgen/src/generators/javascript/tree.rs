//! JavaScript series tree: a JSDoc typedef and a builder per model shape, and the main client.

use std::{collections::BTreeSet, fmt::Write};

use super::{api::generate_api_methods, client::generate_constants};
use crate::{
    Endpoint, IndexSetPattern, TypeSchemas, accessor_of, client_value_type, js_field_name,
    model::{ChildKind, Model, TyExpr, param_name},
    released_type_note, released_types,
};

const RUNTIME: &str = r#"/**
 * Builds a series-tree node, or a leaf, from its base or series name.
 * @typedef {(c: BitviewClient, b: string, ...f: _Make[]) => any} _Make
 */

/**
 * A series-tree node over base `b`. Each child is `[make, template]`: its series name (a leaf, made
 * from its index list) or base (a node, made by its builder) is the template with `*` replaced by
 * `b`, dropping the joining `_` when `b` is empty. Children materialize on first access.
 * @param {BitviewClient} c
 * @param {string} b
 * @param {Record<string, [_Make | readonly Index[], string]>} children
 * @returns {any}
 */
function _n(c, b, children) {
  const node = {};
  // (By index, nothing destructured: no iterator stepped for each child, thousands of nodes on an engine without a JIT.)
  const keys = Object.keys(children);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i], child = children[key], make = child[0], template = child[1];
    Object.defineProperty(node, key, {
      get() {
        const name = template.replace(b ? '*' : /^\*_|_?\*/, b);
        return _lazy(this, key, () => typeof make === 'function' ? make(c, name) : _seriesPattern(c, name, make));
      },
      enumerable: true,
      configurable: true,
    });
  }
  return node;
}

/**
 * The builder of a node whose children are fixed.
 * @param {Record<string, [_Make | readonly Index[], string]>} children
 * @returns {_Make}
 */
const _s = (children) => (c, b) => _n(c, b, children);

"#;

/// One typedef and one builder per shape, children's shapes first: a builder refers to the
/// builders of its fixed children when it is defined.
pub(crate) fn generate_tree(
    output: &mut String,
    model: &Model,
    names: &[String],
    accessors: &[IndexSetPattern],
    undefined_types: &BTreeSet<String>,
) {
    output.push_str(RUNTIME);
    let tree = Tree {
        model,
        names,
        accessors,
        undefined_types,
    };
    for shape in model.shape_order() {
        tree.typedef(output, shape);
        tree.builder(output, shape);
    }
    // Deprecated in words only: TypeScript doesn't mark a deprecated typedef, and moves a
    // `@deprecated` tag in its comment onto the next declaration.
    for (released, shape) in released_types(names) {
        let name = &names[shape];
        writeln!(output, "/**\n * Deprecated. {}", released_type_note(name)).unwrap();
        let params = model.params[shape];
        let generic = if params == 0 {
            String::new()
        } else {
            let letters: Vec<String> = (0..params).map(param_name).collect();
            writeln!(output, " * @template {}", letters.join(", ")).unwrap();
            format!("<{}>", letters.join(", "))
        };
        writeln!(output, " * @typedef {{{name}{generic}}} {released}\n */\n").unwrap();
    }
}

struct Tree<'a> {
    model: &'a Model,
    names: &'a [String],
    accessors: &'a [IndexSetPattern],
    undefined_types: &'a BTreeSet<String>,
}

impl Tree<'_> {
    /// The shape's typedef. Children kept at their released places sit in a class beside it, the
    /// one JSDoc form that marks a single property `@deprecated`; the class is never built.
    fn typedef(&self, output: &mut String, shape: usize) {
        let name = &self.names[shape];
        let params = self.model.params[shape];
        let template = if params > 0 {
            let letters: Vec<String> = (0..params).map(param_name).collect();
            Some(letters.join(", "))
        } else {
            None
        };
        let template_tag = |output: &mut String| {
            if let Some(letters) = &template {
                writeln!(output, " * @template {letters}").unwrap();
            }
        };
        let children: Vec<_> = self.model.shapes[shape]
            .signature
            .0
            .iter()
            .zip(&self.model.child_types[shape])
            .map(|(field, expr)| {
                let ty = match &field.kind {
                    ChildKind::Leaf(access) => format!(
                        "{}<{}>",
                        self.accessors[accessor_of(self.accessors, access)].name,
                        self.ty(expr)
                    ),
                    ChildKind::Branch => self.ty(expr),
                };
                (
                    js_field_name(&field.key),
                    ty,
                    field.deprecation(js_field_name),
                )
            })
            .collect();
        let released = children.iter().any(|(.., note)| note.is_some());
        if released {
            writeln!(output, "/**").unwrap();
            template_tag(output);
            writeln!(output, " */\nclass _{name}Released {{").unwrap();
            for (key, ty, note) in &children {
                if let Some(note) = note {
                    writeln!(output, "  /** @deprecated {note} @type {{{ty}}} */").unwrap();
                    writeln!(output, "  {key} = /** @type {{any}} */ (undefined);").unwrap();
                }
            }
            writeln!(output, "}}").unwrap();
        }
        writeln!(output, "/**").unwrap();
        template_tag(output);
        writeln!(output, " * @typedef {{{{").unwrap();
        for (key, ty, note) in &children {
            if note.is_none() {
                writeln!(output, " *   {key}: {ty},").unwrap();
            }
        }
        let and = if released {
            let args = template
                .map(|letters| format!("<{letters}>"))
                .unwrap_or_default();
            format!(" & _{name}Released{args}")
        } else {
            String::new()
        };
        writeln!(output, " * }}{and}}} {name}\n */").unwrap();
    }

    fn builder(&self, output: &mut String, shape: usize) {
        let name = &self.names[shape];
        let shape_params = self.model.shape_params[shape].len();
        if shape_params == 0 {
            writeln!(output, "const _{name} = _s({{").unwrap();
        } else {
            let makers: Vec<String> = (0..shape_params).map(|i| format!("f{i}")).collect();
            writeln!(output, "/** @type {{_Make}} */").unwrap();
            writeln!(
                output,
                "const _{name} = (c, b, {}) => _n(c, b, {{",
                makers.join(", ")
            )
            .unwrap();
        }
        let shape_def = &self.model.shapes[shape];
        for ((field, rule), expr) in shape_def
            .signature
            .0
            .iter()
            .zip(&shape_def.rules)
            .zip(&self.model.child_types[shape])
        {
            let make = match &field.kind {
                ChildKind::Leaf(access) => format!("_i{}", accessor_of(self.accessors, access) + 1),
                ChildKind::Branch => self.make(shape, expr),
            };
            writeln!(
                output,
                "  {}: [{make}, '{}'],",
                js_field_name(&field.key),
                rule.template()
            )
            .unwrap();
        }
        writeln!(output, "}});\n").unwrap();
    }

    /// A value type with an undefined value of its own (NaN, a sentinel) is nullable: `?Kind`.
    fn ty(&self, expr: &TyExpr) -> String {
        expr.render(self.names, ["<", ">"], &|kind| {
            let value = client_value_type(kind, |element| format!("{element}[]"));
            if self.undefined_types.contains(kind) {
                format!("?{value}")
            } else {
                value
            }
        })
    }

    /// The builder of a branch child typed `expr` inside `shape`, whose own builder receives one
    /// builder per shape parameter as `f0`, `f1`, ...
    fn make(&self, shape: usize, expr: &TyExpr) -> String {
        match expr {
            TyExpr::Param(p) => {
                let at = self.model.shape_params[shape].iter().position(|q| q == p);
                format!(
                    "f{}",
                    at.expect("a branch child's parameter stands for a shape")
                )
            }
            TyExpr::Shape(child, args) => {
                let name = &self.names[*child];
                let child_params = &self.model.shape_params[*child];
                if child_params.is_empty() {
                    return format!("_{name}");
                }
                let makers: Vec<String> = child_params
                    .iter()
                    .map(|&p| self.make(shape, &args[p]))
                    .collect();
                format!("(c, b) => _{name}(c, b, {})", makers.join(", "))
            }
            TyExpr::Value(_) => unreachable!("a branch child is typed by a shape"),
        }
    }
}

pub(crate) fn generate_main_client(
    output: &mut String,
    endpoints: &[Endpoint],
    schemas: &TypeSchemas,
) {
    writeln!(output, "/**").unwrap();
    writeln!(
        output,
        " * A method per API endpoint, and the typed series tree."
    )
    .unwrap();
    writeln!(output, " * @extends BitviewClientBase").unwrap();
    writeln!(output, " */").unwrap();
    writeln!(output, "class BitviewClient extends BitviewClientBase {{").unwrap();

    generate_constants(output);

    writeln!(output, "  /** @returns {{SeriesTree}} */").unwrap();
    writeln!(output, "  get series() {{").unwrap();
    writeln!(
        output,
        "    return _lazy(this, 'series', () => _SeriesTree(this, ''));"
    )
    .unwrap();
    writeln!(output, "  }}\n").unwrap();

    output.push_str(r##"  /**
   * Compute the RapidHash v3 hash-prefix for raw address payload bytes.
   * @param {Uint8Array | ArrayBuffer | ArrayBufferView | number[]} payload
   * @param {number} nibbles
   * @returns {string}
   */
  static addressPayloadHashPrefix(payload, nibbles) {
    return addressPayloadHashPrefix(payload, nibbles);
  }

  /**
   * @param {AddressOutputType} addressType
   * @param {Uint8Array | ArrayBuffer | ArrayBufferView | number[]} payload - Raw payload bytes matching addressType length
   * @param {number} nibbles
   * @param {{ signal?: AbortSignal, onValue?: (value: Frozen<AddressHashPrefixMatches>) => void, cache?: boolean, memCache?: boolean }} [options]
   * @returns {Promise<Frozen<AddressHashPrefixMatches>>}
   */
  getAddressPayloadHashPrefixMatches(addressType, payload, nibbles, options = {}) {
    _validateAddressPayloadForType(addressType, payload);
    const prefix = addressPayloadHashPrefix(payload, nibbles);
    return this.getAddressHashPrefixMatches(addressType, prefix, options);
  }

"##);

    writeln!(output, "  /**").unwrap();
    writeln!(
        output,
        "   * A series by a name known only at runtime; `series` has the typed paths."
    )
    .unwrap();
    writeln!(output, "   * @template {{Index}} I").unwrap();
    writeln!(output, "   * @param {{string}} series").unwrap();
    writeln!(
        output,
        "   * @param {{I}} index - The index name; date indexes also slice by Date"
    )
    .unwrap();
    writeln!(
        output,
        "   * @returns {{I extends DateIndex ? DateSeriesEndpoint<unknown> : SeriesEndpoint<unknown>}}"
    )
    .unwrap();
    writeln!(output, "   */").unwrap();
    writeln!(output, "  seriesEndpoint(series, index) {{").unwrap();
    writeln!(
        output,
        "    return /** @type {{any}} */ (_endpoint(this, series, index));"
    )
    .unwrap();
    writeln!(output, "  }}\n").unwrap();

    generate_api_methods(output, endpoints, schemas);

    writeln!(output, "}}\n").unwrap();

    writeln!(
        output,
        "export {{ BitviewClient, BitviewError, addressPayloadHashPrefix }};"
    )
    .unwrap();
}
