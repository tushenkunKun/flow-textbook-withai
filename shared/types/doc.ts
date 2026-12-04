export type Block =
  | { id: string; type: "paragraph"; text: string }
  | { id: string; type: "exercise"; stem: string; options: string[]; answer: string }

export type Doc = { id: string; blocks: Block[] }
