import React from 'react'
import { useSelector } from 'react-redux'
import { Card, Callout, Tag } from '@blueprintjs/core'

import { getDumpFilePath } from '../debug/api-dump'

const PACKAGE_NAME = 'poi-plugin-drop-counter'

// 毎回新しい配列を返すと useSelector が再描画し続けるので固定の空配列を使う
const EMPTY = []

/*
   store.ext[パッケージ名] に reducer の state が入る。
   package.json で poiPlugin.id を省略しているのでキーはパッケージ名そのもの。

   キーは存在するが中身が {} というタイミングがあるので、
   「キーの有無」ではなくフィールド単位でフォールバックする。
 */
const observedSelector = state => {
  const observed = state.ext?.[PACKAGE_NAME]?.observed
  return Array.isArray(observed) ? observed : EMPTY
}

const formatTime = at => new Date(at).toLocaleTimeString('ja-JP')

const DropCounterMain = () => {
  const observed = useSelector(observedSelector)

  return (
    <div style={{ padding: 8, overflowY: 'auto', height: '100%' }}>
      <Callout intent="primary" title="Step 1: API ダンプ収集中">
        出撃に関わる API レスポンスを記録しています。
        1 回出撃したあとで下記ファイルを確認してください。
        <div style={{ marginTop: 8, fontFamily: 'monospace', fontSize: '0.85em', wordBreak: 'break-all' }}>
          {getDumpFilePath()}
        </div>
      </Callout>

      <Card style={{ marginTop: 8 }}>
        <h5 className="bp6-heading">観測したアクション（新しい順）</h5>
        {observed.length === 0 ? (
          <p className="bp6-text-muted">まだ何も届いていません。出撃すると記録されます。</p>
        ) : (
          <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {observed.map(entry => (
              <li key={`${entry.at}-${entry.path}`} style={{ marginBottom: 4 }}>
                <Tag minimal style={{ marginRight: 8 }}>{formatTime(entry.at)}</Tag>
                <code>{entry.path}</code>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  )
}

export { DropCounterMain }
