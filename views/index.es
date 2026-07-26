import React, { useMemo } from 'react'
import { useSelector, useDispatch } from 'react-redux'
import {
  Card,
  Callout,
  Tag,
  Button,
  HTMLSelect,
  InputGroup,
  MenuItem,
} from '@blueprintjs/core'
import { Select } from '@blueprintjs/select'

import { clearRecords, createSession, selectSession, updateSession } from '../redux/actions'
import {
  recordsSelector,
  sessionsSelector,
  activeSessionIdSelector,
  activeSessionSelector,
  inFlightSelector,
  fcdMapSelector,
  masterShipsSelector,
  masterMapareasSelector,
  resolveShipName,
  getShipOptions,
  shipMatchesQuery,
  summarizeRecords,
} from '../selectors'
import {
  getMapOptions,
  getRouteTable,
  getSpotOptions,
  formatMapLabel,
  resolveSpotHistory,
} from '../redux/spot'

const formatTime = at => new Date(at).toLocaleTimeString('ja-JP')
const EMPTY_TARGET_SHIP_IDS = []

const renderShipOption = (ship, { handleClick, handleFocus, modifiers }) => {
  if (!modifiers.matchesPredicate) {
    return null
  }
  return (
    <MenuItem
      key={ship.id}
      active={modifiers.active}
      text={ship.name}
      label={ship.yomi}
      roleStructure="listoption"
      onClick={handleClick}
      onFocus={handleFocus}
    />
  )
}

const DropCounterMain = () => {
  const dispatch = useDispatch()
  const records = useSelector(recordsSelector)
  const sessions = useSelector(sessionsSelector)
  const activeSessionId = useSelector(activeSessionIdSelector)
  const activeSession = useSelector(activeSessionSelector)
  const inFlight = useSelector(inFlightSelector)
  const fcdMap = useSelector(fcdMapSelector)
  const masterShips = useSelector(masterShipsSelector)
  const masterMapareas = useSelector(masterMapareasSelector)
  const targetShipIds = Array.isArray(activeSession?.targetShipIds)
    ? activeSession.targetShipIds
    : EMPTY_TARGET_SHIP_IDS
  const inFlightSpots = inFlight
    ? resolveSpotHistory(
        inFlight.spots,
        inFlight.rawSpots,
        getRouteTable(fcdMap, inFlight.mapId),
      )
    : []
  const displayRecords = useMemo(
    () =>
      records.map(record => {
        const spots = resolveSpotHistory(
          record.spots,
          record.rawSpots,
          getRouteTable(fcdMap, record.mapId),
        )
        return {
          ...record,
          spots,
          retreatedAt:
            record.reached ? null : spots[spots.length - 1] ?? record.retreatedAt ?? null,
        }
      }),
    [records, fcdMap],
  )
  const summary = useMemo(
    () =>
      summarizeRecords(
        displayRecords,
        activeSessionId,
        targetShipIds,
      ),
    [displayRecords, activeSessionId, targetShipIds],
  )
  const mapOptions = useMemo(() => getMapOptions(fcdMap), [fcdMap])
  const spotOptions = useMemo(
    () => getSpotOptions(fcdMap, activeSession?.mapId),
    [fcdMap, activeSession?.mapId],
  )
  const shipOptions = useMemo(() => getShipOptions(masterShips), [masterShips])
  const reachRate = `${(summary.reachRate * 100).toFixed(1)}%`
  const targetDropRate = `${(summary.targetDropRate * 100).toFixed(1)}%`

  return (
    <div style={{ padding: 8, overflowY: 'auto', height: '100%' }}>
      <Callout intent={activeSession ? 'success' : 'warning'} title="堀りカウンター">
        {activeSession ? (
          <>
            記録中: <b>{activeSession.name || activeSession.id}</b>
            {' / 目標海域 '}
            <Tag minimal>
              {activeSession.mapId == null
                ? '未設定'
                : formatMapLabel(
                    activeSession.mapId,
                    masterMapareas,
                    new Date(activeSession.createdAt),
                  )}
            </Tag>
            {' / 目標マス '}
            <Tag minimal>{activeSession.targetSpot ?? '未設定'}</Tag>
          </>
        ) : (
          'セッションが無いため記録していません。下のボタンで作成してください。'
        )}
      </Callout>

      <Card style={{ marginTop: 8 }}>
        <h5 className="bp6-heading">セッション</h5>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <HTMLSelect
            value={activeSessionId ?? ''}
            onChange={event => dispatch(selectSession(event.target.value || null))}
            aria-label="記録するセッション"
          >
            <option value="">記録停止中</option>
            {sessions
              .filter(session => !session.archived)
              .map(session => (
                <option key={session.id} value={session.id}>
                  {session.name || session.id}
                </option>
              ))}
          </HTMLSelect>
          <Button
            small
            intent="primary"
            onClick={() =>
              dispatch(createSession({ name: `堀り ${new Date().toLocaleString('ja-JP')}` }))
            }
          >
            新規作成
          </Button>
        </div>

        {activeSession && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
              gap: 8,
              marginTop: 12,
            }}
          >
            <InputGroup
              value={activeSession.name ?? ''}
              placeholder="イベントラベル"
              aria-label="イベントラベル"
              onChange={event =>
                dispatch(updateSession(activeSession.id, { name: event.target.value }))
              }
            />
            <HTMLSelect
              value={activeSession.mapId ?? ''}
              aria-label="目標海域"
              onChange={event =>
                dispatch(
                  updateSession(activeSession.id, {
                    mapId: event.target.value || null,
                    targetSpot: null,
                  }),
                )
              }
            >
              <option value="">海域を選択</option>
              {mapOptions.map(mapId => (
                <option key={mapId} value={mapId}>
                  {formatMapLabel(mapId, masterMapareas)}
                </option>
              ))}
            </HTMLSelect>
            <HTMLSelect
              value={activeSession.targetSpot ?? ''}
              disabled={!activeSession.mapId}
              aria-label="目標マス"
              onChange={event =>
                dispatch(
                  updateSession(activeSession.id, {
                    targetSpot: event.target.value || null,
                  }),
                )
              }
            >
              <option value="">目標マスを選択</option>
              {spotOptions.map(spot => (
                <option key={spot} value={spot}>
                  {spot} マス
                </option>
              ))}
            </HTMLSelect>
            <div>
              <Select
                items={shipOptions.filter(ship => !targetShipIds.includes(ship.id))}
                itemPredicate={shipMatchesQuery}
                itemRenderer={renderShipOption}
                inputProps={{ placeholder: '艦名・読みで検索' }}
                noResults={
                  <MenuItem
                    disabled
                    text="該当する艦娘がありません"
                    roleStructure="listoption"
                  />
                }
                onItemSelect={ship => {
                  dispatch(
                    updateSession(activeSession.id, {
                      targetShipIds: [...targetShipIds, ship.id],
                    }),
                  )
                }}
                resetOnSelect
              >
                <Button
                  fill
                  alignText="left"
                  rightIcon="caret-down"
                  text="目標艦娘を検索・追加"
                />
              </Select>
              {targetShipIds.map(shipId => (
                <Tag
                  key={shipId}
                  intent="primary"
                  style={{ marginTop: 4, marginRight: 4 }}
                  onRemove={() =>
                    dispatch(
                      updateSession(activeSession.id, {
                        targetShipIds: targetShipIds.filter(id => id !== shipId),
                      }),
                    )
                  }
                >
                  {resolveShipName(masterShips, shipId)}
                </Tag>
              ))}
            </div>
          </div>
        )}
      </Card>

      <Card style={{ marginTop: 8 }}>
        <h5 className="bp6-heading">集計</h5>
        {activeSessionId == null ? (
          <p className="bp6-text-muted">セッションを開始すると集計を表示します。</p>
        ) : (
          <>
            <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap', marginBottom: 12 }}>
              <div>
                <div className="bp6-text-muted">出撃</div>
                <strong style={{ fontSize: 24 }}>{summary.sorties}</strong>
                <span> 回</span>
              </div>
              <div>
                <div className="bp6-text-muted">到達</div>
                <strong style={{ fontSize: 24 }}>{summary.reached}</strong>
                <span> 回（{reachRate}）</span>
              </div>
              {targetShipIds.length > 0 && (
                <div>
                  <div className="bp6-text-muted">
                    {targetShipIds
                      .map(id => resolveShipName(masterShips, id))
                      .join('・')}
                  </div>
                  <strong style={{ fontSize: 24 }}>{summary.targetDrops}</strong>
                  <span> 隻（到達比 {targetDropRate}）</span>
                </div>
              )}
            </div>

            <div style={{ marginBottom: 8 }}>
              <b style={{ marginRight: 8 }}>勝利ランク</b>
              {Object.keys(summary.ranks).length === 0 ? (
                <span className="bp6-text-muted">-</span>
              ) : (
                Object.entries(summary.ranks).map(([rank, count]) => (
                  <Tag key={rank} intent="success" style={{ marginRight: 4 }}>
                    {rank} {count}
                  </Tag>
                ))
              )}
            </div>

            <div style={{ marginBottom: 8 }}>
              <b style={{ marginRight: 8 }}>撤退</b>
              {Object.keys(summary.retreats).length === 0 ? (
                <span className="bp6-text-muted">-</span>
              ) : (
                Object.entries(summary.retreats).map(([spot, count]) => (
                  <Tag key={spot} style={{ marginRight: 4 }}>
                    {spot} {count}
                  </Tag>
                ))
              )}
            </div>

            <div>
              <b style={{ marginRight: 8 }}>ドロップ</b>
              {Object.keys(summary.drops).length === 0 ? (
                <span className="bp6-text-muted">-</span>
              ) : (
                Object.entries(summary.drops)
                  .sort(([, a], [, b]) => b - a)
                  .map(([shipId, count]) => (
                    <Tag key={shipId} intent="warning" style={{ marginRight: 4 }}>
                      {resolveShipName(masterShips, shipId)} {count}
                    </Tag>
                  ))
              )}
            </div>
          </>
        )}
      </Card>

      {inFlight && (
        <Card style={{ marginTop: 8 }}>
          <h5 className="bp6-heading">出撃中</h5>
          <div>
            {formatMapLabel(inFlight.mapId, masterMapareas, new Date(inFlight.startedAt))}
            {' : '}
            {inFlightSpots.join(' → ')}
          </div>
        </Card>
      )}

      <Card style={{ marginTop: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h5 className="bp6-heading" style={{ margin: 0 }}>
            出撃レコード（{records.length} 件）
          </h5>
          <Button
            small
            minimal
            intent="danger"
            icon="trash"
            disabled={records.length === 0}
            onClick={() => {
              const inFlightNotice = inFlight
                ? '\n現在の出撃は、帰投後に新しい1件として記録されます。'
                : ''
              if (
                window.confirm(
                  `出撃レコード ${records.length} 件をすべて削除しますか？${inFlightNotice}`,
                )
              ) {
                dispatch(clearRecords())
              }
            }}
          >
            記録をリセット
          </Button>
        </div>
        {records.length === 0 ? (
          <p className="bp6-text-muted">まだありません。出撃すると記録されます。</p>
        ) : (
          <ul style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {displayRecords.slice().reverse().map(r => {
              const retreatedAt = r.retreatedAt ?? '-'
              return (
                <li key={r.id} style={{ marginBottom: 4 }}>
                  <Tag minimal style={{ marginRight: 8 }}>
                    {formatMapLabel(r.mapId, masterMapareas, new Date(r.startedAt))}
                  </Tag>
                  <Tag minimal style={{ marginRight: 8 }}>{formatTime(r.startedAt)}</Tag>
                  <Tag minimal intent={r.reached ? 'success' : 'none'} style={{ marginRight: 8 }}>
                    {r.reached ? `到達 ${r.rank ?? '-'}` : `撤退 ${retreatedAt}`}
                  </Tag>
                  <code>{r.spots.join('→')}</code>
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
