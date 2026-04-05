export interface StructureNode {
  title: string;
  // Present for PDF pipeline nodes; absent for markdown pipeline nodes during construction
  start_index: number;
  end_index: number;
  node_id?: string;
  summary?: string;
  prefix_summary?: string;
  text?: string;
  line_num?: number;
  nodes?: StructureNode[];
  // Internal fields used during processing
  structure?: string;
  physical_index?: number | null;
  appear_start?: string;
  list_index?: number;
  page?: number;
  page_number?: number;
  start?: string;
  text_token_count?: number;
  level?: number;
}

export interface PageIndexResult {
  doc_name: string;
  doc_description?: string;
  structure: StructureNode[];
  usage?: {
    inputTokens: number;
    outputTokens: number;
    estimatedCostUsd: number;
  };
}

export interface PageIndexConfig {
  model: string;
  toc_check_page_num: number;
  max_page_num_each_node: number;
  max_token_num_each_node: number;
  if_add_node_id: 'yes' | 'no';
  if_add_node_summary: 'yes' | 'no';
  if_add_doc_description: 'yes' | 'no';
  if_add_node_text: 'yes' | 'no';
}

export interface MarkdownConfig extends PageIndexConfig {
  if_thinning: 'yes' | 'no';
  thinning_threshold: number;
  summary_token_threshold: number;
}

export type PageData = [text: string, tokenCount: number];

export interface TitleCheckResult {
  list_index: number;
  answer: 'yes' | 'no';
  title: string;
  page_number: number | null;
}

export interface TocCheckResult {
  toc_content: string | null;
  toc_page_list: number[];
  page_index_given_in_toc: 'yes' | 'no';
}

export type FinishStatus = 'max_output_reached' | 'finished' | 'error';

export interface FixResult {
  list_index: number;
  title: string;
  physical_index: number | null;
  is_valid?: boolean;
}

export interface LogEntry {
  message?: string;
  [key: string]: unknown;
}
