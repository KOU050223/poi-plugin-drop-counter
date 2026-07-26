/*
   プラグイン内部のアクション定義。

   poi 本体から来る `@@Response/kcsapi/...` とは別に、
   セッションの作成・選択といったユーザー操作を表すアクションを持つ。

   type に `@@drop-counter/` を前置するのは、poi の store は
   全プラグインで共有されるため。他プラグインのアクションと衝突しない。
 */

const SESSION_CREATE = '@@drop-counter/session/create'
const SESSION_SELECT = '@@drop-counter/session/select'
const SESSION_UPDATE = '@@drop-counter/session/update'
const SESSION_ARCHIVE = '@@drop-counter/session/archive'
const RECORDS_CLEAR = '@@drop-counter/records/clear'
const P_STATE_READY = '@@drop-counter/p-state/ready'

/*
   セッションを新規作成して、それをアクティブにする。

   id を引数で受け取れるようにしているのは、テストで時刻に依存させないため。
   省略時は現在時刻から作る。
 */
const createSession = ({
  id = `s-${Date.now()}`,
  name = '',
  mapId = null,
  targetSpot = null,
  targetShipIds = [],
  createdAt = Date.now(),
} = {}) => ({
  type: SESSION_CREATE,
  session: {
    id,
    name,
    mapId,
    targetSpot,
    targetShipIds,
    createdAt,
    archived: false,
  },
})

/*
   記録先セッションを切り替える。null を渡すと記録を止める。
   「堀っていない時の通常出撃」を混ぜないための明示的な OFF スイッチ。
 */
const selectSession = sessionId => ({
  type: SESSION_SELECT,
  sessionId,
})

/*
   既存セッションの一部フィールドを更新する（目標マスの変更など）。

   注意: 目標マスを変えても過去のレコードの `reached` は作り直さない。
   記録時点の目標で判定した履歴の意味を、後から書き換えないため（plan.md）。
 */
const updateSession = (sessionId, patch) => ({
  type: SESSION_UPDATE,
  sessionId,
  patch,
})

const archiveSession = (sessionId, archived = true) => ({
  type: SESSION_ARCHIVE,
  sessionId,
  archived,
})

const clearRecords = () => ({
  type: RECORDS_CLEAR,
})

const pStateReady = pState => ({
  type: P_STATE_READY,
  pState,
})

export {
  SESSION_CREATE,
  SESSION_SELECT,
  SESSION_UPDATE,
  SESSION_ARCHIVE,
  RECORDS_CLEAR,
  P_STATE_READY,
  createSession,
  selectSession,
  updateSession,
  archiveSession,
  clearRecords,
  pStateReady,
}
