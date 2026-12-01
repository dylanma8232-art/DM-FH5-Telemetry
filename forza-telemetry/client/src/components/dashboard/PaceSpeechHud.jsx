import { useSyncExternalStore } from 'react';
import { TurnIcon } from './TurnIcon';
import { createPortal } from 'react-dom';
import { speechManager } from '../../utils/speechQueue';

export function PaceSpeechHud() {
  const turns = useSyncExternalStore(speechManager.subscribe, speechManager.getActiveTurns);
  if (!turns?.length) return null;
  return createPortal(
    <aside aria-label="路书播报" style={{
      position: 'fixed', top: 'max(12px, env(safe-area-inset-top))', left: '50%',
      transform: 'translateX(-50%)', zIndex: 1000, pointerEvents: 'none',
      width: 'max-content', maxWidth: 'min(34rem, calc(100vw - 24px))',
      boxSizing: 'border-box', padding: '10px 18px', borderRadius: 8,
      background: '#161b22', color: '#f0f6fc', border: '1px solid #484f58',
      boxShadow: '0 4px 16px rgba(0,0,0,.35)', overflowWrap: 'anywhere',
    }}>
      <ol aria-label="前方弯道" style={{ display: 'flex', alignItems: 'flex-end', gap: 12, margin: 0, padding: 0, listStyle: 'none' }}>
        {turns.map((note, idx) => (
          <li key={note.id} style={{ display: 'grid', justifyItems: 'center', gap: 2 }}>
            <TurnIcon direction={note.direction} severity={note.severity} turnType={note.turnType} size={idx === 0 ? 64 : 44} />
            <strong style={{ fontSize: idx === 0 ? 17 : 14 }}>
              {note.dirLabel}{note.turnType === 'hairpin' || Number(note.severity) === 1 ? '发卡弯' : note.severity}
            </strong>
          </li>
        ))}
      </ol>
    </aside>, document.body
  );
}
