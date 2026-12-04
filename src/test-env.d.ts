// Vite's ?raw imports, for tests that read a file in the repo without Node's types.
declare module '*?raw' {
  const text: string
  export default text
}
