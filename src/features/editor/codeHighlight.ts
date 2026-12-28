export type CodeTokenKind = "keyword" | "string" | "comment" | "number";

export interface CodeToken {
  from: number;
  to: number;
  kind: CodeTokenKind;
}

const HASH_COMMENT_LANGS = new Set([
  "py",
  "python",
  "sh",
  "bash",
  "shell",
  "zsh",
  "fish",
  "yaml",
  "yml",
  "toml",
  "rb",
  "ruby",
  "r",
  "ps1",
  "powershell",
  "ini",
  "dockerfile",
  "makefile",
  "make",
  "perl",
  "pl",
]);

const KEYWORDS = new Set([
  // JS / TS
  "const", "let", "var", "function", "return", "if", "else", "for", "while", "do", "switch", "case",
  "break", "continue", "new", "class", "extends", "import", "export", "from", "default", "async",
  "await", "try", "catch", "finally", "throw", "typeof", "instanceof", "this", "super", "static",
  "public", "private", "protected", "interface", "type", "enum", "implements", "readonly", "declare",
  "namespace", "yield", "true", "false", "null", "undefined", "void", "in", "of", "delete",
  // C / C++ / Java / C# / Go
  "int", "float", "double", "char", "bool", "boolean", "string", "long", "short", "unsigned",
  "struct", "union", "typedef", "sizeof", "package", "func", "map", "chan", "go", "defer", "range",
  "nil", "var",
  // Python
  "def", "lambda", "None", "True", "False", "and", "or", "not", "is", "with", "as", "pass", "elif",
  "except", "raise", "global", "nonlocal", "assert", "del", "self",
  // Rust
  "fn", "mut", "pub", "use", "mod", "match", "trait", "where", "impl", "loop", "move", "ref",
]);

const SLASH_COMMENT_RE =
  /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\b(\d+(?:\.\d+)?)\b|\b([A-Za-z_$][A-Za-z0-9_$]*)\b/g;
const HASH_COMMENT_RE =
  /(#[^\n]*)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\b(\d+(?:\.\d+)?)\b|\b([A-Za-z_$][A-Za-z0-9_$]*)\b/g;

/**
 * 轻量单行代码着色：识别注释、字符串、数字与常见语言关键字。
 * 不依赖完整语法解析，用于编辑态与预览端保持一致的代码块高亮。
 */
export function tokenizeCodeLine(line: string, offset = 0, language = ""): CodeToken[] {
  const lang = language.trim().toLowerCase();
  const re = HASH_COMMENT_LANGS.has(lang) ? HASH_COMMENT_RE : SLASH_COMMENT_RE;
  re.lastIndex = 0;
  const tokens: CodeToken[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(line)) !== null) {
    if (match[0].length === 0) {
      re.lastIndex++;
      continue;
    }
    let kind: CodeTokenKind | null = null;
    if (match[1] !== undefined) kind = "comment";
    else if (match[2] !== undefined) kind = "string";
    else if (match[3] !== undefined) kind = "number";
    else if (match[4] !== undefined && KEYWORDS.has(match[4])) kind = "keyword";
    if (!kind) continue;
    tokens.push({ from: offset + match.index, to: offset + match.index + match[0].length, kind });
  }
  return tokens;
}
