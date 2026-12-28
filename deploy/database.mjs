// Only the worker supplies statement text. All values are bound separately.
export function adapter(query) {
  return {prepare(sql) {
    let n = 0;
    let statement = sql.replace(/\?/g, () => '$' + ++n)
      .replace(/\b(reviews|shares|jobs|settings)\b/g,'agentflow.$1');
    if (statement.startsWith('INSERT OR IGNORE'))
      statement = statement.replace(' OR IGNORE','')+' ON CONFLICT DO NOTHING';
    if (statement.startsWith('INSERT OR REPLACE'))
      statement = statement.replace(' OR REPLACE','')+
        ' ON CONFLICT(id) DO UPDATE SET role=excluded.role,email=excluded.email,actor=NULL WHERE shares.owner=excluded.owner';
    return {bind(...args) {
      const execute = () => query(statement,args);
      return {
        first: async () => (await execute()).rows[0],
        all: async () => ({results:(await execute()).rows}),
        run: async () => ({meta:{changes:(await execute()).count}})
      };
    }};
  }};
}
