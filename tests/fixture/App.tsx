import { createElement as h, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./app.css";

type Item = { id: number; title: string; stage: number };
const seed: Item[] = Array.from({ length: 24 }, (_, i) => ({
  id: 400 + i,
  title: "Project " + (400 + i),
  stage: i % 3,
}));

function Card({ label }: { label: string }) {
  return (
    <article>
      <span>{label}</span>
      <strong>42</strong>
    </article>
  );
}

function ItemCard({ item, move }: { item: Item; move: (s: number) => void }) {
  return (
    <section className="item" data-record-id={"item-" + item.id}>
      <h3>{item.title}</h3>
      <select
        aria-label={"Stage " + item.id}
        value={item.stage}
        onChange={(e) => move(Number(e.target.value))}
      >
        {[0, 1, 2].map((s) => (
          <option key={s} value={s}>
            {"Stage " + s}
          </option>
        ))}
      </select>
    </section>
  );
}

function Board() {
  const [items, setItems] = useState(seed);
  const [reverse, setReverse] = useState(false);
  const [query, setQuery] = useState("");
  const shown = items.filter((i) => i.title.includes(query));
  if (reverse) shown.reverse();
  return (
    <div id="board">
      <div className="toolbar">
        <select
          aria-label="Sort"
          value={reverse ? "reverse" : "normal"}
          onChange={(e) => setReverse(e.target.value === "reverse")}
        >
          <option value="normal">normal</option>
          <option value="reverse">reverse</option>
        </select>
        <input
          placeholder="Search project"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className="columns">
        {[0, 1, 2].map((stage) => (
          <div key={stage} className="column" data-record-id={"stage-" + stage}>
            {shown
              .filter((i) => i.stage === stage)
              .map((item) => (
                <ItemCard
                  key={item.id}
                  item={item}
                  move={(s) =>
                    setItems((all) =>
                      all.map((i) =>
                        i.id === item.id ? { ...i, stage: s } : i,
                      ),
                    )
                  }
                />
              ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function Modal({ close }: { close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog ref={ref} onClose={close}>
      <h2>New order</h2>
      <button onClick={close}>Close</button>
    </dialog>
  );
}

function App() {
  const [open, setOpen] = useState(false);
  return (
    <main>
      <header>
        <h1>Fixture</h1>
        <button
          id="theme"
          aria-label="Theme"
          onClick={() => document.body.classList.toggle("dark")}
        >
          <svg viewBox="0 0 24 24" width="20" height="20">
            <path d="M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9Z" fill="currentColor" />
          </svg>
        </button>
        <button id="new" onClick={() => setOpen(true)}>
          New order
        </button>
      </header>
      <div id="cards">
        {["Revenue", "Orders", "Ticket", "Conversion", "Clients", "Churn"].map(
          (label) => (
            <Card key={label} label={label} />
          ),
        )}
      </div>
      <div id="table">
        <table>
          <thead>
            <tr>
              <th>Order</th>
              <th>Client</th>
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: 20 }, (_, i) => (
              <tr key={i}>
                <td>{"#" + (1000 + i)}</td>
                <td>{"Client " + i}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Board />
      {open && <Modal close={() => setOpen(false)} />}
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
