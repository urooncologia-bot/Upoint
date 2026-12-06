import { useMemo, useState } from 'react';
import { buildMonthGrid } from '../engine/calendarEngine';

const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];

export default function MonthlyCalendar({
  pathway,
  windowRange,
  existingAppointments,
  onConfirmSlot,
}) {
  const [viewDate, setViewDate] = useState(() => new Date(
    windowRange.targetDate.getFullYear(),
    windowRange.targetDate.getMonth(),
    1
  ));
  const [selectedDay, setSelectedDay] = useState(null);

  const year = viewDate.getFullYear();
  const monthIndex = viewDate.getMonth();

  const days = useMemo(() => buildMonthGrid({
    year,
    monthIndex,
    pathway,
    windowRange,
    existingAppointments,
  }), [year, monthIndex, pathway, windowRange, existingAppointments]);

  // Offset per allineare il giorno 1 al lunedì (0=Lun .. 6=Dom)
  const firstDayJs = new Date(year, monthIndex, 1).getDay();
  const emptyCells = firstDayJs === 0 ? 6 : firstDayJs - 1;

  const changeMonth = (delta) => {
    setSelectedDay(null);
    setViewDate(new Date(year, monthIndex + delta, 1));
  };

  const monthLabel = viewDate.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });

  return (
    <section style={{ padding: '0 16px 24px' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
        <button type="button" onClick={() => changeMonth(-1)} style={{ height: '36px', padding: '0 12px' }}>‹</button>
        <strong style={{ textTransform: 'capitalize' }}>{monthLabel}</strong>
        <button type="button" onClick={() => changeMonth(1)} style={{ height: '36px', padding: '0 12px' }}>›</button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '6px', textAlign: 'center' }}>
        {WEEKDAYS.map((d) => (
          <div key={d} style={{ fontSize: '12px', color: 'var(--text-secondary)', paddingBottom: '4px' }}>{d}</div>
        ))}

        {Array.from({ length: emptyCells }).map((_, i) => <div key={`empty-${i}`} />)}

        {days.map((item) => {
          const isYellow = item.status === 'yellow';
          const isForce = item.status === 'forceable_24h';
          const clickable = isYellow || isForce;

          return (
            <button
              key={item.dayNumber}
              type="button"
              disabled={!clickable}
              onClick={() => setSelectedDay(item)}
              style={{
                height: '44px',
                borderRadius: '8px',
                border: isForce ? '2px solid var(--slot-force-border)' : '1px solid var(--border-color)',
                backgroundColor: isYellow ? 'var(--slot-available-bg)' : 'var(--bg-card)',
                color: isYellow ? 'var(--slot-available-text)' : (clickable ? 'var(--text-primary)' : 'var(--slot-disabled-text)'),
                opacity: clickable ? 1 : 0.4,
                fontWeight: clickable ? '700' : '400',
                cursor: clickable ? 'pointer' : 'default',
              }}
            >
              {item.dayNumber}
            </button>
          );
        })}
      </div>

      {selectedDay && (
        <div style={{
          marginTop: '16px',
          padding: '12px',
          borderRadius: '10px',
          backgroundColor: 'var(--bg-card)',
          border: '1px solid var(--border-color)',
        }}>
          <div style={{ marginBottom: '10px', fontWeight: '600' }}>
            {selectedDay.date.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })}
          </div>

          {selectedDay.status === 'yellow' ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {selectedDay.freeSlots.map((slot) => (
                <button
                  key={slot.label}
                  type="button"
                  onClick={() => onConfirmSlot({ date: selectedDay.date, slot, isForced24h: false })}
                  style={{
                    height: '42px',
                    padding: '0 14px',
                    borderRadius: '8px',
                    border: 'none',
                    backgroundColor: 'var(--btn-primary-bg)',
                    color: 'var(--btn-primary-text)',
                    fontWeight: '600',
                    cursor: 'pointer',
                  }}
                >
                  {slot.label}
                </button>
              ))}
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onConfirmSlot({ date: selectedDay.date, slot: null, isForced24h: true })}
              style={{
                width: '100%',
                height: '46px',
                borderRadius: '8px',
                border: '2px solid var(--slot-force-border)',
                backgroundColor: 'transparent',
                color: 'var(--text-primary)',
                fontWeight: '700',
                cursor: 'pointer',
              }}
            >
              Forza visita extra entro 24h
            </button>
          )}
        </div>
      )}
    </section>
  );
}
