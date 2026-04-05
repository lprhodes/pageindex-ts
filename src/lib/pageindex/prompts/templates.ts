export function checkTitleAppearanceAndStartPrompt(title: string, pageText: string): string {
  return `
    You will be given a section title and a page_text.
    Your job is to check two things:
    1. Does the given section appear or start in the given page_text?
    2. Is the section title the first content in the page_text (i.e. it starts at the beginning)?

    Note: do fuzzy matching, ignore any space inconsistency in the page_text.

    The given section title is ${title}.
    The given page_text is ${pageText}.

    Reply format:
    {
        "answer": "yes or no" (yes if the section appears or starts in the page_text, no otherwise),
        "start_begin": "yes or no" (yes if the section starts in the beginning of the page_text, no otherwise)
    }
    Directly return the final JSON structure. Do not output anything else.`;
}

export function tocDetectorPrompt(content: string): string {
  return `
    Your job is to detect if there is a table of content provided in the given text.

    Given text: ${content}

    return the following JSON format:
    {
        "toc_detected": "<yes or no>"
    }

    Directly return the final JSON structure. Do not output anything else.
    Please note: abstract,summary, notation list, figure list, table list, etc. are not table of contents.`;
}

export function tocExtractionCompletenessPrompt(content: string, toc: string): string {
  return `
    You are given a partial document  and a  table of contents.
    Your job is to check if the  table of contents is complete, which it contains all the main sections in the partial document.

    Reply format:
    {
        "completed": "yes" or "no"
    }
    Directly return the final JSON structure. Do not output anything else.
 Document:
${content}
 Table of contents:
${toc}`;
}

export function tocTransformationCompletenessPrompt(rawToc: string, cleanedToc: string): string {
  return `
    You are given a raw table of contents and a  table of contents.
    Your job is to check if the  table of contents is complete.

    Reply format:
    {
        "completed": "yes" or "no"
    }
    Directly return the final JSON structure. Do not output anything else.
 Raw Table of contents:
${rawToc}
 Cleaned Table of contents:
${cleanedToc}`;
}

export function extractTocContentPrompt(content: string): string {
  return `
    Your job is to extract the full table of contents from the given text, replace ... with :

    Given text: ${content}

    Directly return the full table of contents content. Do not output anything else.`;
}

export function detectPageIndexPrompt(tocContent: string): string {
  return `
    You will be given a table of contents.

    Your job is to detect if there are page numbers/indices given within the table of contents.

    Given text: ${tocContent}

    Reply format:
    {
        "page_index_given_in_toc": "<yes or no>"
    }
    Directly return the final JSON structure. Do not output anything else.`;
}

export function tocIndexExtractorPrompt(toc: string, content: string): string {
  return `
    You are given a table of contents in a json format and several pages of a document, your job is to add the physical_index to the table of contents in the json format.

    The provided pages contains tags like <physical_index_X> and <physical_index_X> to indicate the physical location of the page X.

    The structure variable is the numeric system which represents the index of the hierarchy section in the table of contents. For example, the first section has structure index 1, the first subsection has structure index 1.1, the second subsection has structure index 1.2, etc.

    The response should be in the following JSON format:
    [
        {
            "structure": <structure index, "x.x.x" or None> (string),
            "title": <title of the section>,
            "physical_index": "<physical_index_X>" (keep the format)
        },
        ...
    ]

    Only add the physical_index to the sections that are in the provided pages.
    If the section is not in the provided pages, do not add the physical_index to it.
    Directly return the final JSON structure. Do not output anything else.
Table of contents:
${toc}
Document pages:
${content}`;
}

export function tocTransformerPrompt(tocContent: string): string {
  return `
    You are given a table of contents, You job is to transform the whole table of content into a JSON format included table_of_contents.

    structure is the numeric system which represents the index of the hierarchy section in the table of contents. For example, the first section has structure index 1, the first subsection has structure index 1.1, the second subsection has structure index 1.2, etc.

    The response should be in the following JSON format:
    {
    table_of_contents: [
        {
            "structure": <structure index, "x.x.x" or None> (string),
            "title": <title of the section>,
            "page": <page number or None>,
        },
        ...
        ],
    }
    You should transform the full table of contents in one go.
    Directly return the final JSON structure, do not output anything else.
 Given table of contents
:${tocContent}`;
}

export function addPageNumberToTocPrompt(part: string, structure: string): string {
  return `
    You are given an JSON structure of a document and a partial part of the document. Your task is to check if the title that is described in the structure is started in the partial given document.

    The provided text contains tags like <physical_index_X> and <physical_index_X> to indicate the physical location of the page X.

    If the full target section starts in the partial given document, insert the given JSON structure with the "start": "yes", and "start_index": "<physical_index_X>".

    If the full target section does not start in the partial given document, insert "start": "no",  "start_index": None.

    The response should be in the following format.
        [
            {
                "structure": <structure index, "x.x.x" or None> (string),
                "title": <title of the section>,
                "start": "<yes or no>",
                "physical_index": "<physical_index_X> (keep the format)" or None
            },
            ...
        ]
    The given structure contains the result of the previous part, you need to fill the result of the current part, do not change the previous result.
    Directly return the final JSON structure. Do not output anything else.

Current Partial Document:
${part}

Given Structure
${structure}
`;
}

export function generateTocInitPrompt(part: string): string {
  return `
    You are an expert in extracting hierarchical tree structure, your task is to generate the tree structure of the document.

    The structure variable is the numeric system which represents the index of the hierarchy section in the table of contents. For example, the first section has structure index 1, the first subsection has structure index 1.1, the second subsection has structure index 1.2, etc.

    For the title, you need to extract the original title from the text, only fix the space inconsistency.

    The provided text contains tags like <physical_index_X> and <physical_index_X> to indicate the start and end of page X.

    For the physical_index, you need to extract the physical index of the start of the section from the text. Keep the <physical_index_X> format.

    The response should be in the following format.
        [
            {
                "structure": <structure index, "x.x.x"> (string),
                "title": <title of the section, keep the original title>,
                "physical_index": "<physical_index_X> (keep the format)"
            },

        ],


    Directly return the final JSON structure. Do not output anything else.
Given text
:${part}`;
}

export function generateTocContinuePrompt(part: string, previousStructure: string): string {
  return `
    You are an expert in extracting hierarchical tree structure.
    You are given a tree structure of the previous part and the text of the current part.
    Your task is to continue the tree structure from the previous part to include the current part.

    The structure variable is the numeric system which represents the index of the hierarchy section in the table of contents. For example, the first section has structure index 1, the first subsection has structure index 1.1, the second subsection has structure index 1.2, etc.

    For the title, you need to extract the original title from the text, only fix the space inconsistency.

    The provided text contains tags like <physical_index_X> and <physical_index_X> to indicate the start and end of page X. \

    For the physical_index, you need to extract the physical index of the start of the section from the text. Keep the <physical_index_X> format.

    The response should be in the following format.
        [
            {
                "structure": <structure index, "x.x.x"> (string),
                "title": <title of the section, keep the original title>,
                "physical_index": "<physical_index_X> (keep the format)"
            },
            ...
        ]

    Directly return the additional part of the final JSON structure. Do not output anything else.
Given text
:${part}
Previous tree structure
:${previousStructure}`;
}

export function singleTocItemFixerPrompt(sectionTitle: string, content: string): string {
  return `
    You are given a section title and several pages of a document, your job is to find the physical index of the start page of the section in the partial document.

    The provided pages contains tags like <physical_index_X> and <physical_index_X> to indicate the physical location of the page X.

    Reply in a JSON format:
    {
        "physical_index": "<physical_index_X>" (keep the format),
        "verified": "yes or no" (yes if the section title actually appears on the page you chose)
    }
    Directly return the final JSON structure. Do not output anything else.
Section Title:
${sectionTitle}
Document pages:
${content}`;
}

export function generateNodeSummaryPrompt(text: string): string {
  return `You are given a part of a document, your task is to generate a description of the partial document about what are main points covered in the partial document.

    Partial Document Text: ${text}

    Directly return the description, do not include any other text.
    `;
}

export function generateDocDescriptionPrompt(structure: string): string {
  return `Your are an expert in generating descriptions for a document.
    You are given a structure of a document. Your task is to generate a one-sentence description for the document, which makes it easy to distinguish the document from other documents.

    Document Structure: ${structure}

    Directly return the description, do not include any other text.
    `;
}

export const tocContinuationPrompt = `please continue the generation of table of contents , directly output the remaining part of the structure`;

export function tocTransformerContinuationPrompt(rawToc: string, incompleteToc: string): string {
  return `
        Your task is to continue the table of contents json structure, directly output the remaining part of the json structure.
        The response should be in the following JSON format:

        The raw table of contents json structure is:
        ${rawToc}

        The incomplete transformed table of contents json structure is:
        ${incompleteToc}

        Please continue the json structure, directly output the remaining part of the json structure.`;
}
