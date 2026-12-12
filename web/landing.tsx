import {track} from "./track";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity,
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  CircleCheck,
  Folder,
  Globe2,
  Layers,
  Menu,
  Moon,
  Radio,
  SlidersHorizontal,
  Sun,
  Terminal,
  X,
} from "lucide-react";
import "./landing.css";
const repository =
  "https://github.com/YoussefLehroudd/PULSE-Website-API-Monitoring";
const examples = [
  {
    name: "Storefront",
    domain: "store.example",
    ms: [
      63, 70, 69, 77, 79, 75, 85, 70, 71, 74, 88, 77, 65, 81, 79, 76, 84, 81,
      75, 78, 65, 67, 73, 68,
    ],
    group: "Commerce",
    bad: -1,
  },
  {
    name: "Payments API",
    domain: "api.example",
    ms: [
      96, 102, 99, 112, 109, 128, 108, 98, 108, 115, 140, 210, 302, 248, 148,
      114, 108, 112, 105, 98, 95, 107, 110, 104,
    ],
    group: "Commerce",
    bad: 12,
  },
  {
    name: "Media gateway",
    domain: "media.example",
    ms: [
      44, 49, 45, 51, 47, 48, 43, 47, 51, 48, 46, 44, 48, 52, 49, 45, 47, 51,
      50, 47, 43, 41, 45, 46,
    ],
    group: "Delivery",
    bad: -1,
  },
];
function Logo() {
  return (
    <a className="wordmark" href="#top" aria-label="PULSE home">
      <img src="/pulse.svg" alt="" />
      PULSE
    </a>
  );
}
function Open({ small = false, light }: { small?: boolean; light: boolean }) {
  return (
    <a
      className={"open " + (small ? "sm" : "")}
      href={light ? "/dashboard?theme=light" : "/dashboard?theme=dark"}
    >
      Open Dashboard <ArrowUpRight size={16} />
    </a>
  );
}
function Preview() {
  const [id, select] = useState(1);
  const item = examples[id];
  const points = item.ms.map((v, i) => [
    (i * 600) / 23,
    98 - (85 * v) / Math.max(...item.ms),
  ]);
  const line = points.map((p) => p.join(",")).join(" ");
  return (
    <section
      className="console"
      id="product"
      aria-label="Interactive demonstration dashboard"
    >
      <div className="consoleBar">
        <span>
          <Layers size={16} /> Workspace <i>/</i> Service overview
        </span>
        <small className="demoTag">Demo data</small>
      </div>
      <div className="consoleBody">
        <div className="services">
          <h3>Endpoints</h3>
          {examples.map((e, i) => (
            <button
              type="button"
              key={e.name}
              aria-pressed={id === i}
              onClick={() => select(i)}
            >
              <span className="serviceIcon">
                {i === 1 ? <Terminal /> : i === 0 ? <Globe2 /> : <Layers />}
              </span>
              <span>
                <b>{e.name}</b>
                <small>{e.domain}</small>
              </span>
              <i className="led" />
            </button>
          ))}
        </div>
        <div className="plot">
          <div className="plotHead" aria-live="polite">
            <div>
              <small>Response time</small>
              <strong>
                {item.ms.at(-1)} <em>ms</em>
              </strong>
            </div>
            <span>{item.name}</span>
          </div>
          <svg
            role="img"
            aria-label={item.name + " response time across 24 sample checks"}
            viewBox="0 0 600 105"
            preserveAspectRatio="none"
          >
            <path
              d="M0 18H600 M0 54H600 M0 90H600"
              stroke="var(--line)"
              strokeDasharray="3 5"
            />
            <polygon points={"0,105 " + line + " 600,105"} fill="var(--wash)" />
            <polyline
              key={id}
              points={line}
              stroke="var(--green)"
              strokeWidth="2.4"
              fill="none"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <div className="axis">
            <span>First sample</span>
            <span>Latest</span>
          </div>
        </div>
        <div className="history">
          <h3>Check history</h3>
          <div className="bars">
            {Array.from(item.ms.keys()).map((i) => (
              <i
                key={i}
                className={i === item.bad ? "fail" : ""}
                title={i === item.bad ? "HTTP 503" : "HTTP 200"}
              />
            ))}
          </div>
          <small>{item.ms.length} sample checks</small>
          <h3>Incident timeline</h3>
          {item.bad >= 0 ? (
            <>
              <p>
                <i className="led red" />
                HTTP 503 detected
              </p>
              <p>
                <i className="led" />
                Recovery confirmed
              </p>
            </>
          ) : (
            <p>
              <i className="led" />
              No incidents in sample
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
const tabs = [
  { label: "Monitoring", icon: Radio },
  { label: "Assertions", icon: SlidersHorizontal },
  { label: "Projects", icon: Folder },
];
function Features() {
  const [tab, set] = useState(0),
    [pass, toggle] = useState(true);
  return (
    <section id="features" className="featureSection reveal">
      <div className="sectionTitle">
        <div>
          <small className="kicker">FEATURES</small>
          <h2>Inspect every signal.</h2>
        </div>
        <p>
          Follow a request from its monitoring rule to the observation it
          produces.
        </p>
      </div>
      <div className="lab">
        <div className="labChoices">
          {tabs.map(({ label, icon: Icon }, i) => (
            <button
              type="button"
              aria-pressed={tab === i}
              key={label}
              onClick={() => set(i)}
            >
              <Icon size={18} />
              {label}
              <ArrowRight size={15} />
            </button>
          ))}
        </div>
        <div className="sample">
          <div className="sampleBar">
            <Terminal size={15} />
            {["HTTP monitor", "Response assertion", "Project directory"][tab]}
            <small>Demo data</small>
          </div>
          {tab === 0 ? (
            <dl>
              {[
                ["Request", "GET /payments/health"],
                ["Check interval", "5 minutes"],
                ["Expected status", "200 OK"],
                ["Custom header", "Accept: application/json"],
              ].map(([l, v]) => (
                <div key={l}>
                  <dt>{l}</dt>
                  <dd>{v}</dd>
                </div>
              ))}
            </dl>
          ) : tab === 1 ? (
            <div className="assert" aria-live="polite">
              <code>body.status === "ready"</code>
              <p className={pass ? "ok" : "err"}>
                {pass ? "✓ Assertion passed" : "× Unexpected response content"}
              </p>
              <button type="button" onClick={() => toggle(!pass)}>
                Simulate {pass ? "failure" : "recovery"}{" "}
                <ArrowRight size={14} />
              </button>
            </div>
          ) : (
            <dl>
              {examples.map((e) => (
                <div key={e.name}>
                  <dt>{e.group}</dt>
                  <dd>{e.name}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      </div>
    </section>
  );
}
function Landing() {
  const [light, theme] = useState(localStorage.theme === "light"),
    [menu, open] = useState(false);
  useEffect(() => {
    document.documentElement.dataset.theme = light ? "light" : "dark";
    localStorage.theme = light ? "light" : "dark";
  }, [light]);
  useEffect(() => {
    const obs = new IntersectionObserver((es) =>
      es.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add("seen");
          obs.unobserve(e.target);
        }
      }),
    );
    document.querySelectorAll(".reveal").forEach((el) => {
      obs.observe(el);
    });
    if (location.hash)
      document.getElementById(location.hash.slice(1))?.scrollIntoView();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") open(false);
    };
    window.addEventListener("keydown", key);
    return () => {
      obs.disconnect();
      window.removeEventListener("keydown", key);
    };
  }, []);
  return (
    <div className="site" id="top">
      <a className="skip" href="#product">
        Skip to product
      </a>
      <header className="mast">
        <div className="wrap navInner">
          <Logo />
          <nav
            className={menu ? "links show" : "links"}
            aria-label="Main navigation"
          >
            {[
              ["Product", "#product"],
              ["Features", "#features"],
              ["How it works", "#workflow"],
              ["GitHub", repository],
            ].map(([label, href]) => (
              <a key={label} href={href} onClick={() => open(false)}>
                {label}
                {label === "GitHub" && <ArrowUpRight size={12} />}
              </a>
            ))}
          </nav>
          <div className="navActions">
            <button
              type="button"
              aria-label={light ? "Use dark theme" : "Use light theme"}
              onClick={() => theme(!light)}
            >
              {light ? <Moon /> : <Sun />}
            </button>
            <Open small light={light} />
            <button
              type="button"
              className="menuBtn"
              aria-label="Navigation menu"
              aria-expanded={menu}
              onClick={() => open(!menu)}
            >
              {menu ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
      <main>
        <section className="hero wrap">
          <div className="heroCopy">
            <div className="kicker">
              <Activity size={17} /> WEBSITE &amp; API MONITORING
            </div>
            <h1>
              Know before
              <br />
              your users <span>do.</span>
            </h1>
            <p>
              Monitor your websites, APIs, and infrastructure. Detect downtime,
              track performance, and investigate incidents from one powerful
              dashboard.
            </p>
            <div className="heroActions">
              <Open light={light} />
              <a href="#features">
                Explore Features <ArrowDown size={15} />
              </a>
            </div>
          </div>
          <figure className="instrument" aria-hidden="true">
            <div className="scopeTop">
              <span>FIG. 01</span>
              <span>SIGNAL TRACE</span>
            </div>
            <img src="/signal.svg" alt="" fetchPriority="high" />
            <div className="scopeFoot">
              <span>AMPLITUDE / TIME</span>
              <Activity size={15} />
            </div>
          </figure>
        </section>
        <div className="wrap">
          <Preview />
          <Features />
          <section id="workflow" className="steps reveal">
            <small className="kicker">HOW IT WORKS</small>
            <h2>From endpoint to incident.</h2>
            <div>
              {[
                [
                  Globe2,
                  "Add an endpoint",
                  "Choose a website or API and organize it in a project.",
                ],
                [
                  SlidersHorizontal,
                  "Define a healthy response",
                  "Set the expected HTTP status, content assertions and latency threshold.",
                ],
                [
                  CircleCheck,
                  "Follow the evidence",
                  "Inspect response times, confirmed failures and recovery events.",
                ],
              ].map(([I, t, d], i) => {
                const Icon = I as typeof CircleCheck;
                return (
                  <article key={String(t)}>
                    <small>
                      0{i + 1}
                      <Icon size={21} />
                    </small>
                    <h3>{String(t)}</h3>
                    <p>{String(d)}</p>
                  </article>
                );
              })}
            </div>
          </section>
          <section className="closing reveal">
            <div>
              <Activity size={27} />
              <h2>Open your monitoring workspace.</h2>
            </div>
            <Open light={light} />
          </section>
        </div>
      </main>
      <footer className="wrap siteFoot">
        <Logo />
        <a href="#product">Product</a>
        <a href="#features">Features</a>
        <a href={repository}>
          GitHub <ArrowUpRight size={13} />
        </a>
      </footer>
      <p style={{textAlign:"center",fontSize:12,padding:"0 18px 20px",opacity:.75}}>Anonymous traffic statistics include page, referral channel, device type and approximate country for 30 days. We respect Do Not Track.</p>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<Landing />);

track("Home");
