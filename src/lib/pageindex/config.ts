import type { PageIndexConfig } from './types';

const DEFAULT_CONFIG: PageIndexConfig = {
  model: 'google:gemini-3-flash-preview',
  toc_check_page_num: 20,
  max_page_num_each_node: 10,
  max_token_num_each_node: 20000,
  if_add_node_id: 'yes',
  if_add_node_summary: 'yes',
  if_add_doc_description: 'yes',
  if_add_node_text: 'yes',
};

export function loadConfig(userOpt?: Partial<PageIndexConfig>): PageIndexConfig {
  if (!userOpt) return { ...DEFAULT_CONFIG };
  const unknownKeys = Object.keys(userOpt).filter(k => !(k in DEFAULT_CONFIG));
  if (unknownKeys.length > 0) {
    throw new Error(`Unknown config keys: ${unknownKeys.join(', ')}`);
  }
  return { ...DEFAULT_CONFIG, ...userOpt };
}

/** Allow override of the model from environment variable */
export function getModelFromEnv(): string {
  return process.env.PAGEINDEX_MODEL || DEFAULT_CONFIG.model;
}
