export interface TimeSlider {
  /** Move the handle to the simulated hour (ignored while the user drives it). */
  sync(hour: number): void;
}

function formatHour(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  return `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
}

/** Hour scrubber: retints the sky and throttles foot and car traffic. */
export function mountTimeSlider(
  host: HTMLElement,
  initialHour: number,
  onChange: (hour: number) => void,
  onAuto: () => void,
): TimeSlider {
  host.innerHTML = [
    '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px">',
    '<b style="color:#8ce9f7;letter-spacing:.05em">HORA DO DIA</b>',
    `<span data-clock style="color:#f5b942;font-weight:700">${formatHour(initialHour)}</span>`,
    '</div>',
    `<input data-hour type="range" min="0" max="24" step="0.25" value="${initialHour}" ` +
      'style="width:100%;accent-color:#22d3ee;margin:6px 0 0" />',
    '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:6px">',
    '<span data-note class="muted" style="font-size:11px">tráfego e céu seguem a hora</span>',
    '<button class="btn" data-auto style="padding:3px 8px;font-size:11px">Auto</button>',
    '</div>',
  ].join('');

  const input = host.querySelector<HTMLInputElement>('[data-hour]');
  const clock = host.querySelector<HTMLElement>('[data-clock]');
  const note = host.querySelector<HTMLElement>('[data-note]');
  const auto = host.querySelector<HTMLButtonElement>('[data-auto]');
  if (!input || !clock || !note || !auto) throw new Error('time slider markup is incomplete');

  let manual = false;
  const paint = (hour: number): void => {
    clock.textContent = formatHour(hour);
  };
  paint(initialHour);

  input.addEventListener('input', () => {
    manual = true;
    note.textContent = 'hora manual';
    paint(Number(input.value));
    onChange(Number(input.value));
  });

  auto.addEventListener('click', () => {
    manual = false;
    note.textContent = 'hora automática';
    onAuto();
  });

  return {
    sync(hour: number): void {
      if (manual) return;
      input.value = String(hour);
      paint(hour);
    },
  };
}
