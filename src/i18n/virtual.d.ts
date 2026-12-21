declare module 'virtual:landas-messages/*' {
  const table: Record<string, string | ((inputs: object) => string)>;
  export default table;
}
