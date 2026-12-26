import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildQuerySoql, handleQueryRecords } from '../dist/tools/query.js';
import {
  paginateSearchResults,
  handleSearchObjects,
} from '../dist/tools/search.js';
import {
  appendApexListPagination,
  handleReadApex,
} from '../dist/tools/readApex.js';
import {
  appendApexTriggerListPagination,
  handleReadApexTrigger,
} from '../dist/tools/readApexTrigger.js';

test('buildQuerySoql omits OFFSET when not supplied', () => {
  const soql = buildQuerySoql({
    objectName: 'Account',
    fields: ['Id', 'Name'],
    limit: 10,
  });
  assert.equal(soql, 'SELECT Id, Name FROM Account LIMIT 10');
  assert.ok(!/OFFSET/i.test(soql));
  assert.ok(!/COUNT\s*\(/i.test(soql));
});

test('buildQuerySoql appends OFFSET when supplied', () => {
  const soql = buildQuerySoql({
    objectName: 'Contact',
    fields: ['Id'],
    whereClause: "LastName = 'Smith'",
    orderBy: 'Name',
    limit: 5,
    offset: 100,
  });
  assert.equal(
    soql,
    "SELECT Id FROM Contact WHERE LastName = 'Smith' ORDER BY Name LIMIT 5 OFFSET 100",
  );
});

test('handleQueryRecords uses generated SOQL without COUNT', async () => {
  const queries = [];
  const conn = {
    query: async (soql) => {
      queries.push(soql);
      return { records: [{ Id: '1', Name: 'Acme' }] };
    },
  };

  await handleQueryRecords(conn, {
    objectName: 'Account',
    fields: ['Id', 'Name'],
    offset: 25,
  });

  assert.equal(queries.length, 1);
  assert.equal(queries[0], 'SELECT Id, Name FROM Account OFFSET 25');
  assert.ok(!/COUNT\s*\(/i.test(queries[0]));
});

test('paginateSearchResults slices with limit and offset', () => {
  const items = ['a', 'b', 'c', 'd', 'e'];
  assert.deepEqual(paginateSearchResults(items, 1, 2), ['b', 'c']);
  assert.deepEqual(paginateSearchResults(items, 4, 10), ['e']);
  assert.deepEqual(paginateSearchResults(items, 0), items);
});

test('handleSearchObjects slices filtered describeGlobal results', async () => {
  const conn = {
    describeGlobal: async () => ({
      sobjects: [
        { name: 'Account', label: 'Account', custom: false },
        { name: 'Contact', label: 'Contact', custom: false },
        { name: 'AccountHistory', label: 'Account History', custom: false },
        { name: 'WorkOrder', label: 'Work Order', custom: false },
      ],
    }),
  };

  const result = await handleSearchObjects(conn, {
    searchPattern: 'account',
    offset: 1,
    limit: 1,
  });

  assert.equal(result.isError, false);
  assert.match(result.content[0].text, /Found 1 matching objects/);
  assert.match(result.content[0].text, /AccountHistory/);
  assert.doesNotMatch(result.content[0].text, /^Account\n/m);
});

test('appendApexListPagination adds LIMIT and OFFSET', () => {
  const base = 'SELECT Id, Name FROM ApexClass ORDER BY Name';
  const soql = appendApexListPagination(base, { limit: 50, offset: 10 });
  assert.equal(soql, `${base} LIMIT 50 OFFSET 10`);
});

test('handleReadApex listing appends pagination to SOQL', async () => {
  const queries = [];
  const conn = {
    query: async (soql) => {
      queries.push(soql.replace(/\s+/g, ' ').trim());
      return { records: [{ Name: 'FooController' }] };
    },
  };

  await handleReadApex(conn, {
    namePattern: 'Foo',
    limit: 3,
    offset: 6,
  });

  assert.equal(queries.length, 1);
  assert.match(queries[0], /FROM ApexClass WHERE Name LIKE/);
  assert.match(queries[0], /ORDER BY Name LIMIT 3 OFFSET 6/);
});

test('appendApexTriggerListPagination adds LIMIT and OFFSET', () => {
  const base = 'SELECT Id, Name FROM ApexTrigger ORDER BY Name';
  const soql = appendApexTriggerListPagination(base, { limit: 20, offset: 5 });
  assert.equal(soql, `${base} LIMIT 20 OFFSET 5`);
});

test('handleReadApexTrigger listing appends pagination to SOQL', async () => {
  const queries = [];
  const conn = {
    query: async (soql) => {
      queries.push(soql.replace(/\s+/g, ' ').trim());
      return { records: [{ Name: 'AccountTrigger' }] };
    },
  };

  await handleReadApexTrigger(conn, {
    limit: 2,
    offset: 4,
  });

  assert.equal(queries.length, 1);
  assert.match(queries[0], /FROM ApexTrigger/);
  assert.match(queries[0], /ORDER BY Name LIMIT 2 OFFSET 4/);
});