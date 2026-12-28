//! 外部 Markdown 文件读写：编码识别、换行保留、原子保存与外部修改检测。

use crate::atomic::write_bytes_atomic;
use crate::error::AppError;
use encoding_rs::Encoding;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

/// 单个外部文件读取上限（50 MB），避免误选超大文件拖慢界面。
const MAX_FILE_SIZE: u64 = 50 * 1024 * 1024;

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExternalFileInfo {
    pub path: String,
    pub name: String,
    pub dir: String,
    /// UTF-8 文本，换行统一为 `\n`
    pub content: String,
    /// 原文件换行符：`\n` 或 `\r\n`
    pub eol: String,
    /// `utf-8` / `utf-8-bom` / 其他编码名（如 `gbk`）
    pub encoding: String,
    pub modified_at: u64,
    pub size: u64,
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExternalSaveResult {
    pub modified_at: u64,
    pub size: u64,
}

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExternalStat {
    pub exists: bool,
    pub modified_at: u64,
    pub size: u64,
}

pub fn is_markdown_path(path: &Path) -> bool {
    path.extension()
        .and_then(|ext| ext.to_str())
        .map(|ext| {
            matches!(
                ext.to_ascii_lowercase().as_str(),
                "md" | "markdown" | "mdown" | "mkd"
            )
        })
        .unwrap_or(false)
}

/// 从命令行参数中找出第一个存在的 Markdown 文件路径（忽略 `-` 开头的选项，相对路径按 `cwd` 解析）。
pub fn find_markdown_arg<I: IntoIterator<Item = String>>(args: I, cwd: &Path) -> Option<PathBuf> {
    for arg in args {
        if arg.starts_with('-') {
            continue;
        }
        let candidate = PathBuf::from(&arg);
        let full = if candidate.is_absolute() {
            candidate
        } else {
            cwd.join(candidate)
        };
        if full.is_file() && is_markdown_path(&full) {
            return Some(full);
        }
    }
    None
}

fn modified_ms(meta: &fs::Metadata) -> u64 {
    meta.modified()
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0)
}

/// 解码文本字节：识别 UTF-8（含 BOM），否则自动检测编码（中文常见 GBK / GB18030）。
pub fn decode_bytes(bytes: &[u8]) -> (String, String) {
    if bytes.starts_with(&[0xEF, 0xBB, 0xBF]) {
        return (
            String::from_utf8_lossy(&bytes[3..]).into_owned(),
            "utf-8-bom".to_string(),
        );
    }
    if let Ok(text) = std::str::from_utf8(bytes) {
        return (text.to_string(), "utf-8".to_string());
    }
    let mut detector = chardetng::EncodingDetector::new();
    detector.feed(bytes, true);
    let encoding = detector.guess(None, false);
    let (cow, _, _) = encoding.decode(bytes);
    (cow.into_owned(), encoding.name().to_ascii_lowercase())
}

fn detect_eol(text: &str) -> String {
    if text.contains("\r\n") {
        "\r\n".to_string()
    } else {
        "\n".to_string()
    }
}

fn normalize_eol(text: &str) -> String {
    text.replace("\r\n", "\n").replace('\r', "\n")
}

/// 自动识别编码读取文本文件（供外部文件与导入便签共用）。
pub fn read_text_auto(path: &Path) -> Result<(String, String), AppError> {
    let bytes =
        fs::read(path).map_err(|err| AppError::new("io", format!("无法读取文件：{err}")))?;
    Ok(decode_bytes(&bytes))
}

pub fn read_file(path: &Path) -> Result<ExternalFileInfo, AppError> {
    if !is_markdown_path(path) {
        return Err(AppError::new(
            "badPath",
            "仅支持打开 Markdown 文件（.md / .markdown）",
        ));
    }
    let meta = fs::metadata(path)
        .map_err(|err| AppError::new("notFound", format!("无法打开文件：{err}")))?;
    if !meta.is_file() {
        return Err(AppError::new("badPath", "只能打开文件"));
    }
    if meta.len() > MAX_FILE_SIZE {
        return Err(AppError::new(
            "tooLarge",
            "文件过大（超过 50 MB），无法打开",
        ));
    }
    let (raw, encoding) = read_text_auto(path)?;
    let eol = detect_eol(&raw);
    let content = normalize_eol(&raw);
    let path_str = path.to_string_lossy().to_string();
    let name = path
        .file_name()
        .and_then(|name| name.to_str())
        .unwrap_or("未命名.md")
        .to_string();
    let dir = path
        .parent()
        .map(|parent| parent.to_string_lossy().to_string())
        .unwrap_or_default();
    Ok(ExternalFileInfo {
        path: path_str,
        name,
        dir,
        content,
        eol,
        encoding,
        modified_at: modified_ms(&meta),
        size: meta.len(),
    })
}

pub fn save_file(
    path: &Path,
    content: &str,
    eol: &str,
    encoding: &str,
    expected_modified_at: Option<u64>,
    force: bool,
) -> Result<ExternalSaveResult, AppError> {
    if !is_markdown_path(path) {
        return Err(AppError::new(
            "badPath",
            "仅支持保存 Markdown 文件（.md / .markdown）",
        ));
    }
    if !force {
        if let Some(expected) = expected_modified_at {
            let meta = fs::metadata(path)
                .map_err(|err| AppError::new("notFound", format!("文件不存在：{err}")))?;
            if modified_ms(&meta) != expected {
                return Err(AppError::new(
                    "conflict",
                    "文件已被其他程序修改，请重新载入或选择覆盖保存",
                ));
            }
        }
    }

    let normalized = normalize_eol(content);
    let with_eol = if eol == "\r\n" {
        normalized.replace('\n', "\r\n")
    } else {
        normalized
    };
    let bytes: Vec<u8> = match encoding {
        "utf-8-bom" => {
            let mut out = Vec::with_capacity(with_eol.len() + 3);
            out.extend_from_slice(&[0xEF, 0xBB, 0xBF]);
            out.extend_from_slice(with_eol.as_bytes());
            out
        }
        "" | "utf-8" => with_eol.into_bytes(),
        other => {
            let enc = Encoding::for_label(other.as_bytes())
                .ok_or_else(|| AppError::new("encoding", format!("不支持的文本编码：{other}")))?;
            let (cow, _, _) = enc.encode(&with_eol);
            cow.into_owned()
        }
    };

    write_bytes_atomic(path, &bytes)?;
    let meta = fs::metadata(path)?;
    Ok(ExternalSaveResult {
        modified_at: modified_ms(&meta),
        size: meta.len(),
    })
}

pub fn stat_file(path: &Path) -> ExternalStat {
    match fs::metadata(path) {
        Ok(meta) if meta.is_file() => ExternalStat {
            exists: true,
            modified_at: modified_ms(&meta),
            size: meta.len(),
        },
        _ => ExternalStat {
            exists: false,
            modified_at: 0,
            size: 0,
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_dir(tag: &str) -> PathBuf {
        let dir =
            std::env::temp_dir().join(format!("sujian-external-{tag}-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn reads_utf8_and_normalizes_line_endings() {
        let dir = temp_dir("utf8");
        let path = dir.join("笔记.md");
        fs::write(&path, "# 标题\r\n正文\r\n").unwrap();
        let info = read_file(&path).unwrap();
        assert_eq!(info.name, "笔记.md");
        assert_eq!(info.content, "# 标题\n正文\n");
        assert_eq!(info.eol, "\r\n");
        assert_eq!(info.encoding, "utf-8");
        assert_eq!(info.dir, dir.to_string_lossy());
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn saves_with_original_eol_and_encoding() {
        let dir = temp_dir("save");
        let path = dir.join("doc.md");
        fs::write(&path, "# 标题\r\n").unwrap();
        let info = read_file(&path).unwrap();
        let saved = save_file(
            &path,
            "# 新标题\n第二行",
            &info.eol,
            &info.encoding,
            Some(info.modified_at),
            false,
        )
        .unwrap();
        assert_eq!(saved.size, fs::metadata(&path).unwrap().len());
        let raw = fs::read(&path).unwrap();
        assert_eq!(String::from_utf8(raw).unwrap(), "# 新标题\r\n第二行");
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn preserves_utf8_bom() {
        let dir = temp_dir("bom");
        let path = dir.join("bom.md");
        fs::write(&path, b"\xEF\xBB\xBFhello\n").unwrap();
        let info = read_file(&path).unwrap();
        assert_eq!(info.encoding, "utf-8-bom");
        assert_eq!(info.content, "hello\n");
        save_file(
            &path,
            "world\n",
            &info.eol,
            &info.encoding,
            Some(info.modified_at),
            false,
        )
        .unwrap();
        let raw = fs::read(&path).unwrap();
        assert_eq!(&raw[..3], &[0xEF, 0xBB, 0xBF]);
        assert_eq!(&raw[3..], b"world\n");
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn detects_and_roundtrips_gbk() {
        let dir = temp_dir("gbk");
        let path = dir.join("gbk.md");
        let original = "# 中文标题\n第一行内容\n";
        let (encoded, _, _) = encoding_rs::GBK.encode(original);
        fs::write(&path, &encoded).unwrap();
        let info = read_file(&path).unwrap();
        assert_eq!(info.content, original);
        assert_eq!(info.encoding, "gbk");
        save_file(
            &path,
            "# 新标题\n内容",
            &info.eol,
            &info.encoding,
            Some(info.modified_at),
            false,
        )
        .unwrap();
        let raw = fs::read(&path).unwrap();
        let (decoded, _, _) = encoding_rs::GBK.decode(&raw);
        assert_eq!(decoded, "# 新标题\n内容");
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn detects_conflict_unless_forced() {
        let dir = temp_dir("conflict");
        let path = dir.join("c.md");
        fs::write(&path, "old").unwrap();
        let info = read_file(&path).unwrap();
        let err = save_file(
            &path,
            "new",
            "\n",
            "utf-8",
            Some(info.modified_at + 1),
            false,
        )
        .unwrap_err();
        assert_eq!(err.code, "conflict");
        assert_eq!(fs::read_to_string(&path).unwrap(), "old");
        save_file(
            &path,
            "new",
            "\n",
            "utf-8",
            Some(info.modified_at + 1),
            true,
        )
        .unwrap();
        assert_eq!(fs::read_to_string(&path).unwrap(), "new");
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn rejects_non_markdown_paths() {
        let dir = temp_dir("ext");
        let path = dir.join("a.txt");
        fs::write(&path, "x").unwrap();
        assert_eq!(read_file(&path).unwrap_err().code, "badPath");
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn finds_markdown_argument_relative_to_cwd() {
        let dir = temp_dir("args");
        fs::write(dir.join("a.md"), "# a").unwrap();
        fs::write(dir.join("b.txt"), "b").unwrap();
        let args = vec![
            "--flag".to_string(),
            "b.txt".to_string(),
            "a.md".to_string(),
        ];
        assert_eq!(find_markdown_arg(args, &dir), Some(dir.join("a.md")));
        assert_eq!(find_markdown_arg(vec!["--help".to_string()], &dir), None);
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn stat_reports_missing_files() {
        let dir = temp_dir("stat");
        let path = dir.join("x.md");
        assert!(!stat_file(&path).exists);
        fs::write(&path, "abc").unwrap();
        let stat = stat_file(&path);
        assert!(stat.exists);
        assert_eq!(stat.size, 3);
        assert!(stat.modified_at > 0);
        fs::remove_dir_all(&dir).ok();
    }
}
