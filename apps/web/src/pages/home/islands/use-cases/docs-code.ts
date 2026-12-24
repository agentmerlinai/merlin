/* Compiled token data for the abstract docs code motifs. The source strings
   are authored here and tokenized by the site Shiki highlighter; the unit suite
   recompiles them so the static browser payload cannot drift from the source. */
import type { CodeDocument } from '@merlin/ui/code-block';

const ALPHA_SOURCE = `function lorem() {
  if (x) return;
  while (x) {
    if (x) break;
  }
  switch (x) {
    case 1: break;
  }
}`;

const BETA_SOURCE = `// lorem ipsum
const ipsum = {
  dolor: 'sit',
  amet: 1,
};
for (x of ipsum) {
  if (x) return;
}`;

const ALPHA: CodeDocument = [
  [
    {
      "content": "function",
      "role": "keyword"
    },
    {
      "content": " "
    },
    {
      "content": "lorem",
      "role": "fn"
    },
    {
      "content": "() {"
    }
  ],
  [
    {
      "content": "  "
    },
    {
      "content": "if",
      "role": "keyword"
    },
    {
      "content": " (x) "
    },
    {
      "content": "return",
      "role": "keyword"
    },
    {
      "content": ";"
    }
  ],
  [
    {
      "content": "  "
    },
    {
      "content": "while",
      "role": "keyword"
    },
    {
      "content": " (x) {"
    }
  ],
  [
    {
      "content": "    "
    },
    {
      "content": "if",
      "role": "keyword"
    },
    {
      "content": " (x) "
    },
    {
      "content": "break",
      "role": "keyword"
    },
    {
      "content": ";"
    }
  ],
  [
    {
      "content": "  }"
    }
  ],
  [
    {
      "content": "  "
    },
    {
      "content": "switch",
      "role": "keyword"
    },
    {
      "content": " (x) {"
    }
  ],
  [
    {
      "content": "    "
    },
    {
      "content": "case",
      "role": "keyword"
    },
    {
      "content": " "
    },
    {
      "content": "1",
      "role": "constant"
    },
    {
      "content": ": "
    },
    {
      "content": "break",
      "role": "keyword"
    },
    {
      "content": ";"
    }
  ],
  [
    {
      "content": "  }"
    }
  ],
  [
    {
      "content": "}"
    }
  ]
];

const BETA: CodeDocument = [
  [
    {
      "content": "// lorem ipsum",
      "role": "comment"
    }
  ],
  [
    {
      "content": "const",
      "role": "keyword"
    },
    {
      "content": " ipsum = {"
    }
  ],
  [
    {
      "content": "  dolor: "
    },
    {
      "content": "'sit'",
      "role": "string"
    },
    {
      "content": ","
    }
  ],
  [
    {
      "content": "  amet: "
    },
    {
      "content": "1",
      "role": "constant"
    },
    {
      "content": ","
    }
  ],
  [
    {
      "content": "};"
    }
  ],
  [
    {
      "content": "for",
      "role": "keyword"
    },
    {
      "content": " (x of ipsum) {"
    }
  ],
  [
    {
      "content": "  "
    },
    {
      "content": "if",
      "role": "keyword"
    },
    {
      "content": " (x) "
    },
    {
      "content": "return",
      "role": "keyword"
    },
    {
      "content": ";"
    }
  ],
  [
    {
      "content": "}"
    }
  ]
];

export const DOCS_CODE = {
  alpha: { language: 'typescript', source: ALPHA_SOURCE, tokens: ALPHA },
  beta: { language: 'typescript', source: BETA_SOURCE, tokens: BETA },
} as const;
