import { Tool } from "@modelcontextprotocol/sdk/types.js";
import { SalesforceObject } from "../types/salesforce";

export const SEARCH_OBJECTS: Tool = {
  name: "salesforce_search_objects",
  description: "Search for Salesforce standard and custom objects by name pattern. Examples: 'Account' will find Account, AccountHistory; 'Order' will find WorkOrder, ServiceOrder__c etc.",
  inputSchema: {
    type: "object",
    properties: {
      searchPattern: {
        type: "string",
        description: "Search pattern to find objects (e.g., 'Account Coverage' will find objects like 'AccountCoverage__c')"
      },
      limit: {
        type: "number",
        description: "Maximum number of matching objects to return after filtering (slice from offset).",
      },
      offset: {
        type: "number",
        description: "Number of matching objects to skip after filtering before applying limit.",
      },
    },
    required: ["searchPattern"]
  },
  annotations: {
    readOnlyHint: true
  }
};

export interface SearchObjectsArgs {
  searchPattern: string;
  limit?: number;
  offset?: number;
}

function validatePaginationNumber(
  value: number | undefined,
  name: string,
): string | undefined {
  if (value == null) return undefined;
  if (value < 0 || !Number.isInteger(value)) {
    return `${name} must be a non-negative integer`;
  }
  return undefined;
}

/** Slice filtered object search results (exported for testing). */
export function paginateSearchResults<T>(
  items: T[],
  offset?: number,
  limit?: number,
): T[] {
  const start = offset ?? 0;
  if (limit != null) {
    return items.slice(start, start + limit);
  }
  return items.slice(start);
}

export async function handleSearchObjects(conn: any, args: SearchObjectsArgs) {
  const { searchPattern, limit, offset } = args;

  const limitError = validatePaginationNumber(limit, "limit");
  if (limitError) {
    return {
      content: [{ type: "text", text: limitError }],
      isError: true,
    };
  }
  const offsetError = validatePaginationNumber(offset, "offset");
  if (offsetError) {
    return {
      content: [{ type: "text", text: offsetError }],
      isError: true,
    };
  }

  // Get list of all objects
  const describeGlobal = await conn.describeGlobal();
  
  // Process search pattern to create a more flexible search
  const searchTerms = searchPattern.toLowerCase().split(' ').filter(term => term.length > 0);
  
  // Filter objects based on search pattern
  const matchingObjects = describeGlobal.sobjects.filter((obj: SalesforceObject) => {
    const objectName = obj.name.toLowerCase();
    const objectLabel = obj.label.toLowerCase();
    
    // Check if all search terms are present in either the API name or label
    return searchTerms.every(term => 
      objectName.includes(term) || objectLabel.includes(term)
    );
  });

  const page = paginateSearchResults<SalesforceObject>(matchingObjects, offset, limit);

  if (page.length === 0) {
    const text =
      matchingObjects.length === 0
        ? `No Salesforce objects found matching "${searchPattern}".`
        : `No objects in this page for "${searchPattern}" (offset ${offset ?? 0} past ${matchingObjects.length} match(es)).`;
    return {
      content: [{
        type: "text",
        text,
      }],
      isError: false,
    };
  }

  // Format the output
  const formattedResults = page.map((obj: SalesforceObject) => 
    `${obj.name}${obj.custom ? ' (Custom)' : ''}\n  Label: ${obj.label}`
  ).join('\n\n');

  const totalNote =
    page.length < matchingObjects.length
      ? ` (showing ${page.length} of ${matchingObjects.length} matches)`
      : "";

  return {
    content: [{
      type: "text",
      text: `Found ${page.length} matching objects${totalNote}:\n\n${formattedResults}`
    }],
    isError: false,
  };
}