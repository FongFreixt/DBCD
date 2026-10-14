import { readFile, writeFile } from 'node:fs/promises'
// Byte-for-byte copies keep each independently deployed cloud object self-contained.
for (const name of ['hand-scoring', 'scoring']) {
  const source = new URL(`../uniCloud-alipay/cloudfunctions/mahjong-game/${name}.js`, import.meta.url)
  const target = new URL(`../uniCloud-alipay/cloudfunctions/mahjong-room/${name}.js`, import.meta.url)
  await writeFile(target, await readFile(source))
}
