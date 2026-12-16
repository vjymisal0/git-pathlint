export type IssueCode =
  | 'case-collision'
  | 'unicode-collision'
  | 'file-directory'
  | 'windows-reserved'
  | 'windows-character'
  | 'windows-ending'
  | 'path-length';

export interface PathIssue {
  code: IssueCode;
  /** Paths from the root of the repository. Directories end in a slash. */
  paths: string[];
  message: string;
}

export interface LintOptions {
  /** All file paths in a previous snapshot. Suppresses unchanged issues. */
  baseline?: Iterable<string>;
  /** Maximum repository-relative path length, measured in UTF-16 code units. */
  maxPath?: number;
}

export interface LintResult {
  /** Number of distinct input files, excluding implied directories. */
  checked: number;
  /** Number of findings suppressed by the baseline. */
  existing: number;
  issues: PathIssue[];
}

/** Inspect paths only. This function performs no filesystem or Git operations. */
export function lintPaths(paths: Iterable<string>, options?: LintOptions): LintResult;
