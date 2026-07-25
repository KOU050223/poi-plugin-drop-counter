import React from 'react'
import { useSelector, useDispatch } from 'react-redux'
import { Card, Callout, Tag, Button } from '@blueprintjs/core'

import { createSession, selectSession } from '../redux/actions'
import {
  recordsSelector,
  activeSessionIdSelector,
  activeSessionSelector,
  inFlightSelector,
  fcdMapSelector,
  masterShipsSelector,
  resolveShipName,
} from '../selectors'
import { getRouteTable, resolveSpotHistory } from '../redux/spot'

const formatTime = at => new Date(at).toLocaleTimeString('ja-JP')

/*
   Step 2 の動作確認用の暫定 UI。
   セッションの設定 UI（目標海域・目標マス・目標艦の選択）と
   集計表示は Step 5 で作る。ここは「記録が本当に積まれるか」を
   実機で見るための最小限。
 */
const DropCounterMain = () => {
  const dispatch = useDispatch()
  const records = useSelector(recordsSelector)
  const activeSessionId = useSelector(activeSessionIdSelector)
  const activeSession = useSelector(activeSessionSelector)
  const inFlight = useSelector(inFlightSelector)
  const fcdMap = useSelector(fcdMapSelector)
  const masterShips = useSelector(masterShipsSelector)
  const inFlightSpots = inFlight
    ? resolveSpotHistory(
        inFlight.spots,
        inFlight.rawSpots,
        getRouteTable(fcdMap, inFlight.mapId),
      )
    : []

  return (
    <div style={{ padding: 8, overflowY: 'auto', height: '100%' }}>
      <Callout intent={activeSession ? 'success' : 'warning'} title="Step 2: 出撃レコードの構築">
        {activeSession ? (
          <>
            記録中: <b>{activeSession.name || activeSession.id}</b>
            {' / 目標マス '}
            <Tag minimal>{activeSession.targetSpot ?? '未設定'}</Tag>
          </>
        ) : (
          'セッションが無いため記録していません。下のボタンで作成してください。'
        )}
      </Callout>

      <Card style={{ marginTop: 8 }}>
        <h5 className="bp6-heading">セッション</h5>
        <Button
          small
          intent="primary"
          onClick={() =>
            dispatch(createSession({ name: `動作確認 ${new Date().toLocaleString('ja-JP')}` }))
          }
        >
          新規セッションを作って記録開始
        </Button>
        {activeSessionId != null && (
          <Button small style={{ marginLeft: 8 }} onClick={() => dispatch(selectSession(null))}>
            記録を止める
          </Button>
        )}
      </Card>

      {inFlight && (
        <Card style={{ marginTop: 8 }}>
          <h5 className="bp6-heading">出撃中</h5>
          <div>
            {inFlight.mapId} : {inFlightSpots.join(' → ')}
          </div>
        </Card>
      )}

      <Card style={{ marginTop: 8 }}>
        <h5 className="bp6-heading">出撃レコード（{records.length} 件）</h5>
        {records.length === 0 ? (
          <p className="bp6-text-muted">まだありません。出撃すると記録されます。</p>
        ) : (
          <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {records.slice().reverse().map(r => {
              const spots = resolveSpotHistory(
                r.spots,
                r.rawSpots,
                getRouteTable(fcdMap, r.mapId),
              )
              const retreatedAt = spots[spots.length - 1] ?? r.retreatedAt ?? '-'
              return (
                <li key={r.id} style={{ marginBottom: 4 }}>
                  <Tag minimal style={{ marginRight: 8 }}>{formatTime(r.startedAt)}</Tag>
                  <Tag minimal intent={r.reached ? 'success' : 'none'} style={{ marginRight: 8 }}>
                    {r.reached ? `到達 ${r.rank ?? '-'}` : `撤退 ${retreatedAt}`}
                  </Tag>
                  <code>{spots.join('→')}</code>
                  {r.drops.length > 0 && (
                    <Tag intent="warning" style={{ marginLeft: 8 }}>
                      ドロップ {r.drops.map(id => resolveShipName(masterShips, id)).join(', ')}
                    </Tag>
                  )}
                </li>
              )
            })}
          </ul>
        )}
      </Card>
    </div>
  )
}

export { DropCounterMain }
