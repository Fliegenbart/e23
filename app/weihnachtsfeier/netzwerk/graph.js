const { sin, cos, PI, min, max, abs, sqrt, hypot } = Math;
const paper = "#f5f5f0", ink = "#171a1f", blue = "#1546fa", green = "#00805d";
const tau = PI * 2;

export function makeGraph(people, pairs) {
  const count = people.length;
  const nodes = people.map(({ id, name }, index) => {
    const lat = 1 - (2 * index + 1) / count;
    const words = name.trim().split(/\s+/);
    const label = words.length > 1 ? words[0] + " " + words.at(-1)[0] + "." : words[0];
    return { id, label, lat, radius: sqrt(1 - lat * lat), angle: index * PI * (3 - sqrt(5)),
      a: tau * index / count - PI * .75, index, x: 0, y: 0, z: 0 };
  });
  const byId = new Map(nodes.map(node => [node.id, node]));
  const links = pairs.map(({ a, b, done }) => [byId.get(a), byId.get(b), done]);
  // Even for the largest list the selected person's fan is always complete.
  // Limit only the background mesh, distributing edges around the whole circle.
  const background = [];
  const stride = max(1, Math.ceil(count * (count - 1) / 14000));
  let index = 0;
  nodes.forEach((a, i) => {
    for (let j = i + 1; j < count; j++) {
      if ((index++ + i * i) % stride === 0) background.push([a, nodes[j]]);
    }
  });
  return { nodes, byId, links, background };
}

export function mountGraph(canvas, read, select) {
  const g = canvas.getContext("2d");
  let graph, width, height, cx, cy, r, mobile;
  let time = 0, last = 0, spin = 0, tilt = .24, morph = 0, age = 0;
  let hover = null, drag = null, frame, previous, prior;
  function size() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    const dpr = min(window.devicePixelRatio || 1, 2);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    mobile = width / height <= 1.1 || width <= 720;
    cx = width * (mobile ? .5 : .65);
    cy = height * (mobile ? .65 : .5);
    r = mobile ? min(width * .414, height * .228) : min(width * .265, height * .363);
    prior = null;
  }
  function dot(x, y, radius, color) {
    g.beginPath();
    g.arc(x, y, radius, 0, tau);
    g.fillStyle = color;
    g.fill();
  }
  function segment(a, b, color, weight) {
    g.beginPath();
    g.moveTo(a.x, a.y);
    g.lineTo(b.x, b.y);
    g.lineWidth = weight;
    g.strokeStyle = color;
    g.stroke();
  }
  function draw(state) {
    const { nodes, byId, links, background } = graph;
    const focus = byId.get(state.selected) || byId.get(hover);
    const scale = max(.65, r / 350);
    const radial = !mobile && morph < .5 && r > 165;
    g.fillStyle = paper;
    g.fillRect(0, 0, width, height);
    for (const p of nodes) {
      const x = p.radius * cos(p.angle + spin), z = p.radius * sin(p.angle + spin);
      const y = p.lat * cos(tilt) - z * sin(tilt);
      p.z = (z * cos(tilt) + p.lat * sin(tilt)) * morph;
      p.x = cx + r * ((1 - morph) * cos(p.a) + morph * x);
      p.y = cy + r * ((1 - morph) * sin(p.a) + morph * y);
    }
    const possible = !state.curated;
    const edges = possible ? background : links;
    const neighbors = new Set();
    if (possible) {
      g.lineWidth = max(.38, .57 * scale);
      g.strokeStyle = focus ? "rgba(26,44,77,.048)" : "rgba(26,44,77,.14)";
      for (let i = 0; i < edges.length; i += 48) {
        g.beginPath();
        for (let j = i; j < min(i + 48, edges.length); j++) {
          const [a, b] = edges[j];
          g.moveTo(a.x, a.y);
          g.lineTo(b.x, b.y);
        }
        g.stroke();
      }
      if (focus) {
        const f = state.paused || !state.selected ? 1 : 1 - (1 - min(1, age * 1.6)) ** 3;
        for (const p of nodes) {
          if (p === focus) continue;
          segment(focus, { x: focus.x + (p.x - focus.x) * f, y: focus.y + (p.y - focus.y) * f },
            p.id === hover ? blue : "rgba(21,70,250,.55)", p.id === hover ? 2.8 : scale);
        }
      }
    } else {
      for (const [a, b, done] of links) {
        const active = !focus || a === focus || b === focus;
        if (active) { neighbors.add(a); neighbors.add(b); }
        segment(a, b, active ? (done ? green : blue) : "#d7d9de", active ? 1.7 * scale : .7);
      }
    }
    if (!focus && edges.length) {
      for (let i = 0; i < min(8, edges.length); i++) {
        const step = time * .31 + i / 8, f = step % 1;
        const [a, b, done] = edges[(Math.floor(step) + Math.floor(i * edges.length / 8)) % edges.length];
        g.globalAlpha = sin(PI * f);
        if (possible) segment(a, b, blue, scale);
        dot(a.x + (b.x - a.x) * f, a.y + (b.y - a.y) * f, 3 * scale, done ? green : blue);
      }
      g.globalAlpha = 1;
    }
    const sorted = [...nodes].sort((a,b) => a.z - b.z);
    const step = max(1, Math.ceil(nodes.length * 17 / (tau * r)));
    const font = max(11, min(20, r * .041));
    const active = p => p === focus || p.id === hover;
    for (const p of sorted) {
      const radius = active(p) ? 7 * scale : min((3.7 + 1.4 * p.z) * scale, max(1.3, 2 * r / nodes.length));
      dot(p.x, p.y, radius + scale, paper);
      dot(p.x, p.y, radius, active(p) ? blue : !possible && !neighbors.has(p) ? "#969ba3" : ink);
      if (!radial || (!active(p) && p.index % step)) continue;
      g.save();
      g.translate(p.x, p.y);
      const reverse = cos(p.a) < -.001;
      g.rotate(p.a + (reverse ? PI : 0));
      g.textAlign = reverse ? "right" : "left";
      g.textBaseline = "middle";
      g.font = (active(p) ? "bold " : "") + font + "px Arial";
      g.fillStyle = active(p) ? blue : ink;
      g.fillText(p.label, (reverse ? -1 : 1) * max(10, 12 * scale), 0, r * .28);
      g.restore();
    }
    if (radial) return;
    const occupied = [];
    for (const p of sorted.reverse().sort((a,b) => Number(active(b)) - Number(active(a)))) {
      if (!active(p) && (occupied.length >= (mobile ? 5 : 12) || (morph > .5 && p.z < .25))) continue;
      g.font = max(12, font) + "px Arial";
      const len = min(g.measureText(p.label).width + 14, width * .38);
      const x = max(len/2 + 3, min(width - len/2 - 3, p.x)), y = p.y - 19 * scale - 7;
      if (occupied.some(([X,Y,L]) => abs(y-Y) < 30 && abs(x-X) < (L+len)/2+5)) continue;
      occupied.push([x,y,len]);
      g.fillStyle = active(p) ? blue : paper;
      g.fillRect(x-len/2, y-font*.6-5, len, font*1.2+10);
      g.fillStyle = active(p) ? "white" : ink;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(p.label, x, y, len-10);
    }
  }
  function loop(now) {
    const state = read();
    const dt = min(.08, (now-last)/1000);
    last = now;
    if (state.graph !== graph) { graph = state.graph; hover = null; }
    if (previous !== state.selected) { age = 0; previous = state.selected; }
    const target = Number(state.globe);
    if (!state.paused) {
      time += dt;
      age += dt;
      if (!drag && !hover && target) spin += dt * .106;
      morph += (target - morph) * (1 - Math.exp(-dt * 5));
    } else morph = target;
    if (!state.paused || state !== prior) draw(state);
    prior = state;
    frame = requestAnimationFrame(loop);
  }
  function nearest(e) {
    let best = mobile ? 18 : 13, id = null;
    for (const p of graph?.nodes ?? []) {
      const x = e.clientX - p.x, y = e.clientY - p.y;
      let d = hypot(x, y);
      const along = x * cos(p.a) + y * sin(p.a);
      if (!mobile && morph < .5 && along > 0 && along < r * .32)
        d = min(d, abs(x * sin(p.a) - y * cos(p.a)));
      if (d < best) { id = p.id; best = d; }
    }
    return id;
  }
  canvas.onpointerdown = e => {
    canvas.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, a: spin, b: tilt, moved: false };
  };
  canvas.onpointermove = e => {
    if (drag && read().globe) {
      const x = e.clientX - drag.x, y = e.clientY - drag.y;
      drag.moved ||= hypot(x,y) > 5;
      spin = drag.a - x/r;
      tilt = drag.b - y/r;
      hover = null;
    } else hover = nearest(e);
    canvas.style.cursor = hover ? "pointer" : read().globe ? "grab" : "default";
    prior = null;
  };
  canvas.onpointerup = e => {
    if (drag && !drag.moved) select(nearest(e));
    drag = null;
  };
  canvas.onpointercancel = () => { drag = null; };
  canvas.onpointerleave = () => { hover = null; prior = null; };
  size();
  window.addEventListener("resize", size);
  frame = requestAnimationFrame(loop);
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener("resize", size);
    canvas.onpointerdown = canvas.onpointermove = canvas.onpointerup = null;
    canvas.onpointerleave = canvas.onpointercancel = null;
  };
}
