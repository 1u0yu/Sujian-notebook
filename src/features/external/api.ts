import { invoke } from "@tauri-apps/api/core";

export interface ExternalFileInfo {
  path: string;
  name: string;
  dir: string;
  content: string;
  eol: string;
  encoding: string;
  modifiedAt: number;
  size: number;
}

export interface ExternalSaveResult {
  modifiedAt: number;
  size: number;
}

export interface ExternalStat {
  exists: boolean;
  modifiedAt: number;
  size: number;
}

export function openExternalFile(path: string): Promise<ExternalFileInfo> {
  return invoke("external_open", { path });
}

export function saveExternalFile(
  path: string,
  content: string,
  eol: string,
  encoding: string,
  expectedModifiedAt: number | null,
  force = false,
): Promise<ExternalSaveResult> {
  return invoke("external_save", {
    path,
    content,
    eol,
    encoding,
    expectedModifiedAt,
    force,
  });
}

export function statExternalFile(path: string): Promise<ExternalStat> {
  return invoke("external_stat", { path });
}

/** 取出启动参数或单实例回调留下的待打开文件（只能取一次）。 */
export function takePendingExternalFile(): Promise<string | null> {
  return invoke("external_take_pending");
}

/** 读取后端错误对象里的 code（例如 `conflict`）。 */
export function externalErrorCode(error: unknown): string | null {
  if (error && typeof error === "object" && "code" in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "string") return code;
  }
  return null;
}
