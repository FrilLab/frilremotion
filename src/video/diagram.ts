/** Canvas primitives in logical pixels. The caller owns the viewport and time. */
export function diagram(
  c: CanvasRenderingContext2D,
  family: string,
  ink: string,
  paper: string,
  accent: string,
) {
  const line = (
    x: number,
    y: number,
    u: number,
    v: number,
    color = ink,
    width = 2,
    dashed = false,
  ) => {
    c.save();
    c.beginPath();
    c.strokeStyle = color;
    c.lineWidth = width;
    c.lineCap = 'round';
    if (dashed) c.setLineDash([6, 7]);
    c.moveTo(x, y);
    c.lineTo(u, v);
    c.stroke();
    c.restore();
  };
  const rect = (
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    color: string,
    border?: string,
  ) => {
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    c.fillStyle = color;
    c.fill();
    if (border) {
      c.strokeStyle = border;
      c.lineWidth = 2;
      c.stroke();
    }
  };
  const dot = (x: number, y: number, r: number, color = accent) => {
    c.beginPath();
    c.arc(x, y, r, 0, 2 * Math.PI);
    c.fillStyle = color;
    c.fill();
  };
  const label = (
    text: string,
    x: number,
    y: number,
    size = 24,
    color = ink,
    max = 440,
    align: CanvasTextAlign = 'center',
    weight = '700',
  ) => {
    c.font = weight + ' ' + size + 'px ' + family;
    c.fillStyle = color;
    c.textAlign = align;
    c.textBaseline = 'middle';
    const width = c.measureText(text).width;
    if (width > max)
      c.font = weight + ' ' + (size * max) / width + 'px ' + family;
    c.fillText(text, x, y, max);
    return Math.min(size, (size * max) / width);
  };
  const link = (
    x: number,
    y: number,
    u: number,
    v: number,
    p: number,
    color = accent,
    dashed = false,
  ) => {
    line(x, y, u, v, color, 2, dashed);
    dot(x + (u - x) * p, y + (v - y) * p, 6, color);
  };
  const phone = (x: number, y: number, w: number, h: number, fill = paper) => {
    rect(x, y, w, h, 30, fill, ink);
    rect(x + w / 2 - 25, y + 10, 50, 6, 3, ink);
    rect(x + w / 2 - 35, y + h - 15, 70, 4, 2, ink);
  };
  const toggle = (
    x: number,
    y: number,
    p: number,
    off: string,
    on = accent,
  ) => {
    rect(x - 31, y - 16, 62, 32, 16, p > 0.5 ? on : off);
    dot(x - 15 + 30 * p, y, 12, paper);
  };
  const wave = (
    x: number,
    y: number,
    w: number,
    phase: number,
    amp: number,
    color = accent,
  ) => {
    for (let i = 0; i < 33; i++) {
      const h =
        2 +
        amp *
          Math.sin((i * Math.PI) / 32) *
          (0.55 + 0.45 * Math.sin(i * 0.86 + phase));
      rect(x + (w * i) / 33, y - h, w / 52, 2 * h, 3, color);
    }
  };
  const orbit = (
    x: number,
    y: number,
    r: number,
    p: number,
    width = 10,
    color = accent,
  ) => {
    c.beginPath();
    c.arc(x, y, r, -Math.PI / 2, 2 * Math.PI * p - Math.PI / 2);
    c.lineWidth = width;
    c.lineCap = 'round';
    c.strokeStyle = color;
    c.stroke();
  };
  const calendar = (x: number, y: number, date: string, head: string) => {
    if (!/^\d{4}-\d\d-\d\d$/.test(date)) throw Error('Expected ISO date');
    rect(x - 90, y - 78, 180, 156, 16, paper, ink);
    rect(x - 90, y - 78, 180, 44, 14, accent);
    label(head, x, y - 56, 21, paper, 160);
    label(date.slice(0, 4), x, y - 9, 20, ink);
    label(date.slice(5).replace('-', '.'), x, y + 37, 43, ink, 155);
  };
  const receipt = (
    x: number,
    y: number,
    w: number,
    rows: string[][],
    total: string[],
    progress: number,
  ) => {
    const h = 106 + rows.length * 53;
    rect(x, y, w, h, 10, paper);
    for (let i = 0; i < 18; i++)
      dot(x + ((i + 0.5) * w) / 18, y + h - 1, w / 37, paper);
    rows.forEach(([k, v], i) => {
      label(k, x + 18, y + 40 + 53 * i, 22, ink, w * 0.59, 'left');
      if (progress >= (i + 0.4) / (rows.length + 1))
        label(v, x + w - 18, y + 40 + 53 * i, 25, ink, w * 0.32, 'right');
    });
    line(x + 15, y + h - 66, x + w - 15, y + h - 66, ink, 1, true);
    label(total[0], x + 18, y + h - 32, 23, ink, w * 0.48, 'left');
    label(
      progress > 0.72 ? total[1] : '…',
      x + w - 18,
      y + h - 32,
      30,
      ink,
      w * 0.46,
      'right',
    );
  };
  /** Banner with a caller-controlled reveal. All coordinates are logical pixels. */
  const notification = (
    x: number,
    y: number,
    width: number,
    content: {sender: string; time: string; lines: readonly string[]},
    progress = 1,
  ) => {
    const p = Math.min(1, Math.max(0, progress));
    const height = 54 + content.lines.length * 26;
    if (p > 0) {
      c.save();
      c.globalAlpha *= p;
      c.translate(x, y - (1 - p) * height);
      rect(0, 0, width, height, 20, paper);
      dot(20, 24, 7, accent);
      label(content.sender, 36, 24, 19, ink, width - 116, 'left');
      label(content.time, width - 16, 24, 15, ink, 60, 'right');
      content.lines.forEach((text, i) =>
        label(text, 16, 56 + 26 * i, 19, ink, width - 32, 'left'),
      );
      c.restore();
    }
    return height;
  };

  /** Paint the logical 540 x 960 viewport. Scale the context to fit the target. */
  const highway = (
    progress: number,
    vehicle: CanvasImageSource,
    sign?: string,
  ) => {
    if (!Number.isFinite(progress))
      throw new RangeError('Invalid highway progress');
    const p = Math.max(0, Math.min(1, progress));
    const r = rect,
      l = line,
      d = dot,
      t = label,
      white = paper,
      navy = ink,
      teal = accent;
    function grad(a: string, b: string, h = 960) {
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, a);
      g.addColorStop(1, b);
      return g;
    }
    function poly(col: string | CanvasGradient, ...coords: number[]) {
      c.beginPath();
      for (let i = 0; i < coords.length; i += 2)
        c.lineTo(coords[i], coords[i + 1]);
      c.closePath();
      c.fillStyle = col;
      c.fill();
    }
    c.save();
    c.fillStyle = grad('#477a90', '#ffd398', 372);
    c.fillRect(0, 0, 540, 960);
    d(397, 264, 65, '#ffe5af');
    for (let j = 0; j < 3; j++) {
      const pts: number[] = [];
      for (let i = -2; i < 18; i++)
        pts.push(
          i * 46 - p * 20 * (j + 1),
          307 +
            33 * j +
            Math.sin(i * 1.1 + j * 1.7) * 30 +
            Math.sin(i * 2.4) * 12,
        );
      poly(['#b38c80', '#687787', '#334f63'][j], 0, 480, ...pts, 550, 480);
    }
    poly('#344c5d', -80, 390, 610, 390, 610, 960, -80, 960);
    poly(grad('#657581', '#152638'), 172, 390, 368, 390, 1140, 960, -600, 960);
    for (let s of [-1, 1]) {
      l(270 + s * 86, 390, 270 + s * 769, 960, '#eeb65c', 5);
      for (let i = 0; i < 7; i++) {
        let q = ((i + 0.1 + p * 3) / 7) % 1,
          y = 390 + q * q * 550,
          x = 270 + s * (32 + q * q * 230);
        l(x, y, x + s * 43 * q * q, y + 105 * q * q, '#f1e9d8', 1 + q * 7);
      }
    }
    if (sign) {
      c.save();
      c.translate(270, 390);
      let k = 0.53 + 0.81 * p * p + 0.22 * p;
      c.scale(k, k);
      for (let x = -240; x <= 240; x += 160) {
        r(x - 9, -113, 18, 141, 1, '#203649');
        r(x - 16, -59, 32, 93, 7, '#8aa1a5');
        r(x - 13, -51, 26, 35, 3, navy);
        r(x - 22, 28, 44, 10, 4, '#ffd473');
      }
      r(-320, -132, 640, 35, 4, '#234052');
      r(-320, -140, 640, 12, 2, '#f39b4a');
      for (let x of [-160, 0, 160]) {
        r(x - 42, -105, 84, 34, 7, navy);
        l(x, -98, x, -82, '#65fdbc', 4);
        for (let i of [-1, 1]) l(x + i * 9, -90, x, -81, '#65fdbc', 4);
      }
      r(-76, -179, 152, 48, 5, teal, white);
      t(sign, 0, -155, 27, white, 134);
      c.restore();
    }
    c.save();
    c.translate(267 - 6 * Math.sin(p * 3), 605 - 46 * p);
    c.scale(1 - 0.16 * p, 1 - 0.16 * p);
    r(-150, -12, 300, 26, 13, '#101c33a0');
    c.drawImage(vehicle, -133, -140, 266, 146);
    c.restore();
    c.restore();
  };
  return {
    highway,
    notification,
    line,
    rect,
    dot,
    label,
    link,
    phone,
    toggle,
    wave,
    orbit,
    calendar,
    receipt,
  };
}
