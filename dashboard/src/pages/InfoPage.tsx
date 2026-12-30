import React, { useState } from 'react';

// ── Shared primitives ────────────────────────────────────────────────────────

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <p
      style={{
        fontFamily: 'var(--fb)',
        fontSize: 9,
        fontWeight: 700,
        letterSpacing: '3px',
        textTransform: 'uppercase',
        color: 'var(--gold)',
        marginBottom: 10,
      }}
    >
      {children}
    </p>
  );
}

function H2({ children }: { children: React.ReactNode }) {
  return (
    <h2
      style={{
        fontFamily: "'Fraunces', Georgia, serif",
        fontSize: 26,
        fontWeight: 300,
        color: 'var(--dark)',
        marginBottom: 12,
        lineHeight: 1.25,
      }}
    >
      {children}
    </h2>
  );
}

function Body({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <p
      style={{
        fontFamily: 'var(--fb)',
        fontSize: 14,
        color: 'var(--mid)',
        lineHeight: 1.75,
        ...style,
      }}
    >
      {children}
    </p>
  );
}

function Card({ children, style }: { children: React.ReactNode; style?: React.CSSProperties }) {
  return (
    <div
      style={{
        backgroundColor: 'var(--white)',
        borderRadius: 10,
        padding: '28px 32px',
        boxShadow: '0 1px 4px rgba(0,51,102,0.07)',
        border: '1px solid rgba(0,51,102,0.07)',
        ...style,
      }}
    >
      {children}
    </div>
  );
}

// ── Business View ────────────────────────────────────────────────────────────

function PainPointIcon({ label, icon }: { label: string; icon: string }) {
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 10,
        padding: '20px 16px',
        backgroundColor: 'rgba(224,52,72,0.05)',
        borderRadius: 10,
        border: '1px solid rgba(224,52,72,0.15)',
        flex: 1,
        minWidth: 140,
      }}
    >
      <span style={{ fontSize: 28 }}>{icon}</span>
      <span
        style={{
          fontFamily: 'var(--fb)',
          fontSize: 12,
          color: 'var(--risk-high-text)',
          textAlign: 'center',
          lineHeight: 1.4,
        }}
      >
        {label}
      </span>
    </div>
  );
}

function AdvantageRow({ title, description }: { title: string; description: string }) {
  return (
    <div
      style={{
        display: 'flex',
        gap: 16,
        alignItems: 'flex-start',
        padding: '16px 0',
        borderBottom: '1px solid rgba(0,51,102,0.06)',
      }}
    >
      <div
        style={{
          width: 8,
          height: 8,
          borderRadius: '50%',
          backgroundColor: 'var(--gold)',
          flexShrink: 0,
          marginTop: 6,
        }}
      />
      <div>
        <p
          style={{
            fontFamily: 'var(--fb)',
            fontSize: 13,
            fontWeight: 600,
            color: 'var(--dark)',
            marginBottom: 3,
          }}
        >
          {title}
        </p>
        <Body style={{ fontSize: 13, marginBottom: 0 }}>{description}</Body>
      </div>
    </div>
  );
}

function BusinessView() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 40 }}>
      {/* Problem statement */}
      <Card>
        <SectionLabel>The Problem</SectionLabel>
        <H2>
          Compliance teams cannot keep pace with{' '}
          <em style={{ fontStyle: 'italic' }}>call volume</em>
        </H2>
        <Body>
          Financial services firms operate under strict conduct obligations — MiFID II, FCA COBS,
          SEC Regulation Best Interest — that require agents to present products accurately, avoid
          pressure tactics, and not make unsubstantiated return claims. When compliance teams can
          listen to only a sample of calls, violations in the rest go unseen, and those that are
          found are often found late.
        </Body>

        <div
          style={{
            display: 'flex',
            gap: 12,
            flexWrap: 'wrap',
            marginTop: 24,
          }}
        >
          <PainPointIcon icon="📋" label="Only a sample of calls reviewed by hand" />
          <PainPointIcon icon="⏱" label="Violations found late" />
          <PainPointIcon icon="💸" label="Action only after the harm is done" />
          <PainPointIcon icon="❓" label="No measure of what was missed" />
        </div>
      </Card>

      {/* How it works */}
      <Card>
        <SectionLabel>How It Works</SectionLabel>
        <H2>
          Calls are scored <em style={{ fontStyle: 'italic' }}>after they end</em>, not while they
          happen
        </H2>
        <Body>
          Once a call has ended, ESO transcribes the audio, separates the speakers and removes
          personal data. A rule engine then checks the transcript for prohibited promises, pressure
          tactics and missing disclaimers. A language model reads what the agent said, with the rule
          matches, and gives its own score. The final score is the higher of the two. Supervisors
          can log an agent alert, a pause request or a note. ESO does not contact the agent or
          control the call.
        </Body>

        {/* Workflow steps */}
        <div
          style={{
            display: 'flex',
            gap: 0,
            marginTop: 28,
            overflow: 'hidden',
            borderRadius: 8,
            border: '1px solid rgba(0,51,102,0.1)',
          }}
        >
          {[
            { step: '1', label: 'Audio capture', sub: 'Phone system not connected yet' },
            { step: '2', label: 'Transcription', sub: 'After the call, with speaker labels' },
            { step: '3', label: 'Rule engine', sub: '12 rules in English and Spanish' },
            { step: '4', label: 'LLM scoring', sub: 'Claude reads what the agent said' },
            { step: '5', label: 'Dashboard', sub: 'Score and alerts appear' },
          ].map((item, i, arr) => (
            <div
              key={item.step}
              style={{
                flex: 1,
                padding: '16px 14px',
                backgroundColor: i % 2 === 0 ? 'var(--light)' : 'var(--white)',
                borderRight: i < arr.length - 1 ? '1px solid rgba(0,51,102,0.08)' : 'none',
                textAlign: 'center',
              }}
            >
              <div
                style={{
                  width: 28,
                  height: 28,
                  borderRadius: '50%',
                  backgroundColor: 'var(--primary)',
                  color: 'var(--white)',
                  fontFamily: 'var(--fb)',
                  fontSize: 11,
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 10px',
                }}
              >
                {item.step}
              </div>
              <p
                style={{
                  fontFamily: 'var(--fb)',
                  fontSize: 11,
                  fontWeight: 700,
                  color: 'var(--dark)',
                  marginBottom: 4,
                  textTransform: 'uppercase',
                  letterSpacing: '1px',
                }}
              >
                {item.label}
              </p>
              <p
                style={{
                  fontFamily: 'var(--fb)',
                  fontSize: 11,
                  color: 'var(--mid)',
                  lineHeight: 1.4,
                }}
              >
                {item.sub}
              </p>
            </div>
          ))}
        </div>
      </Card>

      {/* Roles */}
      <Card>
        <SectionLabel>Who Uses It</SectionLabel>
        <H2>Three roles, one platform</H2>
        <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', marginTop: 8 }}>
          {[
            {
              role: 'Supervisor',
              color: 'var(--primary)',
              bg: 'rgba(0,51,102,0.05)',
              border: 'rgba(0,51,102,0.15)',
              description:
                'Sees scored calls on the risk heatmap and rule matches in the alert feed. Can log an agent alert, a pause request or a note, and flag false positives. Sees the calls of every desk.',
            },
            {
              role: 'Compliance',
              color: '#6B21A8',
              bg: 'rgba(107,33,168,0.05)',
              border: 'rgba(107,33,168,0.15)',
              description:
                'Reads transcripts with the flagged phrases and the LLM rationale. Exports the report of a call as JSON. Reviews calls picked by ESO, most of them at random, to measure what the system misses.',
            },
            {
              role: 'Agent',
              color: '#0369A1',
              bg: 'rgba(3,105,161,0.05)',
              border: 'rgba(3,105,161,0.15)',
              description:
                'The person whose calls are scored. Has no access to the dashboard and receives no messages from ESO, so supervisors must contact agents directly.',
            },
          ].map((r) => (
            <div
              key={r.role}
              style={{
                flex: 1,
                minWidth: 200,
                padding: '20px 22px',
                backgroundColor: r.bg,
                border: `1px solid ${r.border}`,
                borderRadius: 10,
              }}
            >
              <p
                style={{
                  fontFamily: 'var(--fb)',
                  fontSize: 11,
                  fontWeight: 700,
                  letterSpacing: '2px',
                  textTransform: 'uppercase',
                  color: r.color,
                  marginBottom: 8,
                }}
              >
                {r.role}
              </p>
              <Body style={{ fontSize: 13, marginBottom: 0 }}>{r.description}</Body>
            </div>
          ))}
        </div>
      </Card>

      {/* Core advantages */}
      <Card>
        <SectionLabel>Core Advantages</SectionLabel>
        <H2>What differentiates this approach</H2>
        <div style={{ marginTop: 8 }}>
          <AdvantageRow
            title="A measure of what the system misses"
            description="Each night ESO picks calls for people to review, most of them at random. Their verdicts are used to estimate how many violations went undetected, which alerts alone cannot show."
          />
          <AdvantageRow
            title="Hybrid scoring — deterministic + probabilistic"
            description="Rules catch known phrases, and each match can be traced to a written rule. The LLM can raise the score when it finds a problem that the rules do not cover. It can never lower the score that the rules give."
          />
          <AdvantageRow
            title="Full audit trail per call"
            description="Each score is stored with its rule matches and the version of the rules, prompt and models that produced it. When the LLM was used, its rationale and hashes of the prompt and response are kept too. Supervisor actions are logged."
          />
          <AdvantageRow
            title="Open audio interface"
            description="ESO reads audio chunks from a Kafka topic, so it is not tied to one phone system. The adapter that connects a phone system is not included and has to be built."
          />
          <AdvantageRow
            title="Call audio stays in-house by default"
            description="With self-hosted Whisper, audio and full transcripts stay on the firm's infrastructure. For LLM scoring, the agent's lines and the detected phrases go to Anthropic's Claude API after automated PII redaction, which can miss personal data. Choosing Azure for speech-to-text sends audio to Microsoft."
          />
        </div>
      </Card>
    </div>
  );
}

// ── Engineering View ─────────────────────────────────────────────────────────

function TechRow({ layer, tech, role }: { layer: string; tech: string; role: string }) {
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: '140px 200px 1fr',
        gap: 16,
        padding: '12px 0',
        borderBottom: '1px solid rgba(0,51,102,0.06)',
        alignItems: 'start',
      }}
    >
      <p
        style={{
          fontFamily: 'var(--fb)',
          fontSize: 10,
          fontWeight: 700,
          letterSpacing: '2px',
          textTransform: 'uppercase',
          color: 'var(--primary-60)',
        }}
      >
        {layer}
      </p>
      <p
        style={{
          fontFamily: "'Fraunces', Georgia, serif",
          fontSize: 14,
          color: 'var(--dark)',
        }}
      >
        {tech}
      </p>
      <Body style={{ fontSize: 13, marginBottom: 0 }}>{role}</Body>
    </div>
  );
}

// SVG architecture diagram — data pipeline
function PipelineDiagram() {
  const box = (
    x: number,
    y: number,
    w: number,
    h: number,
    label: string,
    sub: string,
    fill: string,
    textColor: string = '#1C1C2E',
  ) => (
    <g key={label}>
      <rect x={x} y={y} width={w} height={h} rx={6} fill={fill} />
      <text
        x={x + w / 2}
        y={y + h / 2 - 7}
        textAnchor="middle"
        fontFamily="'Plus Jakarta Sans', sans-serif"
        fontSize={11}
        fontWeight={700}
        fill={textColor}
      >
        {label}
      </text>
      <text
        x={x + w / 2}
        y={y + h / 2 + 9}
        textAnchor="middle"
        fontFamily="'Plus Jakarta Sans', sans-serif"
        fontSize={9}
        fill={textColor === '#ffffff' ? 'rgba(255,255,255,0.7)' : '#6B7280'}
      >
        {sub}
      </text>
    </g>
  );

  const arrow = (x1: number, y1: number, x2: number, y2: number, label?: string) => (
    <g key={`${x1}-${y1}-${x2}-${y2}`}>
      <defs>
        <marker
          id={`ah-${x1}-${x2}`}
          markerWidth="6"
          markerHeight="6"
          refX="3"
          refY="3"
          orient="auto"
        >
          <path d="M0,0 L6,3 L0,6 Z" fill="#9CA3AF" />
        </marker>
      </defs>
      <line
        x1={x1}
        y1={y1}
        x2={x2}
        y2={y2}
        stroke="#9CA3AF"
        strokeWidth={1.5}
        markerEnd={`url(#ah-${x1}-${x2})`}
      />
      {label && (
        <text
          x={(x1 + x2) / 2}
          y={y1 - 5}
          textAnchor="middle"
          fontFamily="'Plus Jakarta Sans', sans-serif"
          fontSize={8}
          fill="#9CA3AF"
        >
          {label}
        </text>
      )}
    </g>
  );

  return (
    <svg
      viewBox="0 0 860 320"
      style={{ width: '100%', height: 'auto', display: 'block' }}
      aria-label="Data pipeline diagram"
      role="img"
    >
      {/* Background */}
      <rect width={860} height={320} rx={10} fill="#F4F6F9" />

      {/* Lane backgrounds */}
      <rect x={10} y={10} width={840} height={46} rx={6} fill="rgba(0,51,102,0.05)" />
      <text
        x={20}
        y={30}
        fontFamily="'Plus Jakarta Sans', sans-serif"
        fontSize={8}
        fontWeight={700}
        letterSpacing={2}
        fill="rgba(0,51,102,0.4)"
      >
        CAPTURE
      </text>
      <rect x={10} y={66} width={840} height={46} rx={6} fill="rgba(0,51,102,0.04)" />
      <text
        x={20}
        y={86}
        fontFamily="'Plus Jakarta Sans', sans-serif"
        fontSize={8}
        fontWeight={700}
        letterSpacing={2}
        fill="rgba(0,51,102,0.4)"
      >
        PROCESSING
      </text>
      <rect x={10} y={122} width={840} height={46} rx={6} fill="rgba(0,51,102,0.03)" />
      <text
        x={20}
        y={142}
        fontFamily="'Plus Jakarta Sans', sans-serif"
        fontSize={8}
        fontWeight={700}
        letterSpacing={2}
        fill="rgba(0,51,102,0.4)"
      >
        MESSAGING
      </text>
      <rect x={10} y={178} width={840} height={46} rx={6} fill="rgba(0,51,102,0.04)" />
      <text
        x={20}
        y={198}
        fontFamily="'Plus Jakarta Sans', sans-serif"
        fontSize={8}
        fontWeight={700}
        letterSpacing={2}
        fill="rgba(0,51,102,0.4)"
      >
        PERSISTENCE
      </text>
      <rect x={10} y={234} width={840} height={76} rx={6} fill="rgba(0,51,102,0.05)" />
      <text
        x={20}
        y={254}
        fontFamily="'Plus Jakarta Sans', sans-serif"
        fontSize={8}
        fontWeight={700}
        letterSpacing={2}
        fill="rgba(0,51,102,0.4)"
      >
        PRESENTATION
      </text>

      {/* Row 1 — Capture */}
      {box(60, 18, 110, 30, 'Telephony', 'not connected', 'rgba(0,51,102,0.12)')}
      {arrow(170, 33, 210, 33)}
      {box(210, 18, 110, 30, 'Ingestion Svc', 'no audio input yet', 'rgba(0,51,102,0.18)')}
      {arrow(320, 33, 360, 33)}
      {box(360, 18, 100, 30, 'Airflow DAG', 'eso_stt_v1', 'rgba(0,51,102,0.12)')}
      {arrow(460, 33, 500, 33)}
      {box(500, 18, 100, 30, 'Whisper STT', 'large-v3', 'rgba(200,152,42,0.15)')}
      {arrow(600, 33, 640, 33)}
      {box(640, 18, 110, 30, 'Diarization', 'speaker labels', 'rgba(0,51,102,0.12)')}

      {/* Row 2 — Processing */}
      {box(60, 74, 120, 30, 'Rule Engine', '12 rules', 'rgba(224,52,72,0.12)')}
      {arrow(180, 89, 220, 89)}
      {box(220, 74, 120, 30, 'Claude', 'LLM_MODEL setting', 'rgba(200,152,42,0.2)')}
      {arrow(340, 89, 390, 89, 'risk score')}
      {box(390, 74, 130, 30, 'Score Publisher', 'risk + events', 'rgba(0,51,102,0.18)')}
      {arrow(520, 89, 560, 89)}
      {box(560, 74, 110, 30, 'Prompt Audit', 'hashes only', 'rgba(107,33,168,0.12)')}

      {/* Row 3 — Kafka */}
      {box(60, 130, 140, 30, 'eso.scores.calls', 'Kafka topic', '#003366', '#ffffff')}
      {box(220, 130, 140, 30, 'eso.events.risk', 'Kafka topic', '#003366', '#ffffff')}
      {box(380, 130, 140, 30, 'eso.audio.*.desk', 'Kafka topic', '#003366', '#ffffff')}
      {box(540, 130, 140, 30, 'eso.alerts.ops', 'Kafka topic', '#003366', '#ffffff')}

      {/* Row 4 — Persistence */}
      {box(60, 186, 150, 30, 'PostgreSQL', 'calls + utterances', 'rgba(39,185,124,0.15)')}
      {box(230, 186, 140, 30, 'risk_events', 'rule matches', 'rgba(39,185,124,0.12)')}
      {box(390, 186, 140, 30, 'llm_prompt_audits', 'hashes, rationale', 'rgba(107,33,168,0.1)')}
      {box(550, 186, 140, 30, 'interventions', 'supervisor log', 'rgba(0,51,102,0.1)')}

      {/* Arrows DB → API */}
      {arrow(130, 216, 130, 242)}
      {arrow(300, 216, 350, 242)}

      {/* Row 5 — Presentation */}
      {box(60, 242, 120, 30, 'Express API', 'REST + WS', 'rgba(0,51,102,0.15)')}
      {arrow(180, 257, 220, 257)}
      {box(220, 242, 120, 30, 'Socket.io', 'live push', 'rgba(200,152,42,0.15)')}
      {arrow(340, 257, 380, 257)}
      {box(380, 242, 120, 30, 'React Dashboard', 'Vite + TS', 'rgba(0,51,102,0.12)')}
      {arrow(500, 257, 540, 257)}
      {box(540, 242, 120, 30, 'Auth0 / RBAC', 'JWT + roles', 'rgba(107,33,168,0.1)')}
      {arrow(660, 257, 700, 257)}
      {box(700, 242, 120, 30, 'Prometheus', '+ Grafana', 'rgba(240,112,32,0.12)')}
    </svg>
  );
}

// SVG auth / request flow diagram
function AuthFlowDiagram() {
  const col = (x: number, label: string) => (
    <g key={label}>
      <text
        x={x}
        y={22}
        textAnchor="middle"
        fontFamily="'Plus Jakarta Sans', sans-serif"
        fontSize={10}
        fontWeight={700}
        fill="#003366"
      >
        {label}
      </text>
      <line
        x1={x}
        y1={28}
        x2={x}
        y2={280}
        stroke="rgba(0,51,102,0.12)"
        strokeWidth={1}
        strokeDasharray="4 3"
      />
    </g>
  );

  const msg = (x1: number, x2: number, y: number, label: string, returning = false) => {
    const dir = x2 > x1 ? 1 : -1;
    return (
      <g key={`${x1}-${x2}-${y}`}>
        <defs>
          <marker id={`mh-${y}`} markerWidth="6" markerHeight="6" refX="3" refY="3" orient="auto">
            <path d="M0,0 L6,3 L0,6 Z" fill={returning ? '#9CA3AF' : '#003366'} />
          </marker>
        </defs>
        <line
          x1={x1}
          y1={y}
          x2={x2 - dir * 6}
          y2={y}
          stroke={returning ? '#9CA3AF' : '#003366'}
          strokeWidth={returning ? 1 : 1.5}
          strokeDasharray={returning ? '5 3' : undefined}
          markerEnd={`url(#mh-${y})`}
        />
        <text
          x={(x1 + x2) / 2}
          y={y - 5}
          textAnchor="middle"
          fontFamily="'Plus Jakarta Sans', sans-serif"
          fontSize={9}
          fill={returning ? '#9CA3AF' : '#374151'}
        >
          {label}
        </text>
      </g>
    );
  };

  const cols = [80, 220, 380, 540, 700];

  return (
    <svg
      viewBox="0 0 780 300"
      style={{ width: '100%', height: 'auto', display: 'block' }}
      aria-label="Request and authentication flow diagram"
      role="img"
    >
      <rect width={780} height={300} rx={10} fill="#F4F6F9" />
      {col(cols[0], 'Browser')}
      {col(cols[1], 'Auth0')}
      {col(cols[2], 'Express API')}
      {col(cols[3], 'PostgreSQL')}
      {col(cols[4], 'Kafka')}

      {msg(cols[0], cols[1], 55, 'login / redirect')}
      {msg(cols[1], cols[0], 80, 'JWT (access_token)', true)}
      {msg(cols[0], cols[2], 110, 'GET /api/calls/:id/detail  Bearer <JWT>')}
      {msg(cols[2], cols[1], 135, 'fetch public keys (JWKS)')}
      {msg(cols[2], cols[3], 160, 'SELECT call, transcript, scores')}
      {msg(cols[3], cols[2], 185, 'rows', true)}
      {msg(cols[2], cols[0], 210, 'JSON response', true)}
      {msg(cols[0], cols[2], 240, 'WS connect  socket.handshake.auth.token')}
      {msg(cols[2], cols[4], 265, 'subscribe  eso.scores.calls')}
      {msg(cols[4], cols[2], 290, 'push on new score → io.emit(callScore)', true)}
    </svg>
  );
}

function EngineeringView() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 40 }}>
      {/* Tech stack */}
      <Card>
        <SectionLabel>Tech Stack</SectionLabel>
        <H2>Components and their responsibilities</H2>
        <div style={{ marginTop: 16 }}>
          <TechRow
            layer="Capture"
            tech="Node.js Ingestion Service"
            role="Library that splits audio into 15-second chunks and publishes them to a Kafka topic per desk, eso.audio.{region}.{desk}. The service starts but does not accept audio yet: the phone system connection is not built."
          />
          <TechRow
            layer="Transcription"
            tech="Whisper large-v3 (Airflow)"
            role="The DAG eso_stt_v1 reads the audio of a finished call, transcribes it with Whisper (or Azure), labels the speakers with pyannote, removes personal data and stores the transcript. Nothing in the repository starts the DAG when a call ends."
          />
          <TechRow
            layer="Rule Engine"
            tech="Deterministic matcher"
            role="12 rules in YAML files, in English and Spanish: prohibited promises, pressure tactics and missing disclaimers. They ignore sentences that deny the claim, customers' questions and, when the call supports the speaker labels, customers' statements. A call that breaks a Critical rule scores at least 61."
          />
          <TechRow
            layer="LLM Scoring"
            tech="Claude API"
            role="Receives the agent's lines, after PII redaction, and the rule matches. Returns a score (0–100) and a short rationale. LLM_MODEL sets the model. If the API is unavailable, the rule-only score is published and the LLM score is added later."
          />
          <TechRow
            layer="Messaging"
            tech="Apache Kafka + Zookeeper"
            role="Carries raw audio (kept 24 hours), rule matches on eso.events.risk and final scores on eso.scores.calls (kept 7 days), pipeline failures on eso.alerts.ops, and audio deletion requests on eso.retention.audio-purge."
          />
          <TechRow
            layer="Persistence"
            tech="PostgreSQL 16 + TimescaleDB"
            role="Stores calls, transcripts, rule matches, scores, prompt audits, interventions, false-positive flags and call reviews. The call_risk_scores table is a TimescaleDB hypertable. The SQL schema is in infra/docker/postgres/init."
          />
          <TechRow
            layer="API"
            tech="Express + Socket.io (Node.js)"
            role="REST endpoints for calls, reports, interventions, feedback and reviews. Socket.io sends each new score, alert and intervention to every connected dashboard as soon as it is published. Prometheus metrics are exposed on /metrics."
          />
          <TechRow
            layer="Frontend"
            tech="React 18 + Vite + TypeScript"
            role="Single-page application with state-based routing (no router library). Shared WebSocket connection hoisted to the App root feeds both the nav badge and the dashboard heatmap. Inline CSS with design tokens — no CSS framework dependency."
          />
          <TechRow
            layer="Auth"
            tech="Auth0 + RBAC"
            role="Three roles: supervisor, compliance, agent. Roles encoded as a custom claim (https://eso.internal/role) in the JWT. API enforces role per endpoint. A demo bypass token (development and test only) enables sandbox testing without an Auth0 tenant."
          />
          <TechRow
            layer="Observability"
            tech="Prometheus + Grafana + Alertmanager"
            role="The API exposes request counts and durations, open WebSocket connections, calls in memory and interventions. Scoring time is not measured. Alert rules, a Grafana dashboard and PagerDuty routing are provided as configuration files."
          />
          <TechRow
            layer="Infrastructure"
            tech="Docker Compose (dev) / Kubernetes (draft)"
            role="Development stack runs via docker compose up -d with hot-reload bind mounts for api/src and dashboard/src. The Kubernetes files are not ready to deploy: most of the images they name cannot be built from the repository. They plan for Argo Rollouts and HashiCorp Vault."
          />
        </div>
      </Card>

      {/* Pipeline diagram */}
      <Card>
        <SectionLabel>Data Pipeline</SectionLabel>
        <H2>End-to-end data flow</H2>
        <Body style={{ marginBottom: 20 }}>
          After a call ends, its audio goes through transcription, rule evaluation and LLM scoring.
          The pipeline writes the results both to PostgreSQL and to Kafka. The API reads new scores
          and alerts from Kafka, and call details from PostgreSQL. The two boxes marked as not
          connected show the part that is still to be built.
        </Body>
        <PipelineDiagram />
      </Card>

      {/* Auth / request flow */}
      <Card>
        <SectionLabel>Request &amp; Auth Flow</SectionLabel>
        <H2>How a dashboard session works end-to-end</H2>
        <Body style={{ marginBottom: 20 }}>
          The browser exchanges credentials with Auth0 and receives a short-lived JWT. Every
          subsequent REST call and the WebSocket handshake carry that token in the Authorization
          header or socket handshake auth object. The API verifies the signature against Auth0's
          public keys on each request and keeps no session state.
        </Body>
        <AuthFlowDiagram />
      </Card>

      {/* Key design decisions */}
      <Card>
        <SectionLabel>Design Decisions</SectionLabel>
        <H2>Architecture trade-offs</H2>
        <div style={{ marginTop: 8 }}>
          <AdvantageRow
            title="Kafka between the pipeline and the dashboard"
            description="Kafka carries audio into the pipeline, and scores and alerts out of it. A new consumer can be added without changing the existing services. The cost is more to operate: Zookeeper and topic management. Inside the pipeline, Airflow passes data between the steps."
          />
          <AdvantageRow
            title="Hybrid deterministic + LLM scoring"
            description="Calling Claude for every sentence would add cost and delay, so it runs once per call. The rules handle known phrases and work without the LLM. The LLM can pick up wording that the rules do not list. How well it does so on real calls has not been measured."
          />
          <AdvantageRow
            title="In-memory call store on the API"
            description="The API keeps the 500 most recent scores in memory, so the heatmap needs no database query. The list is lost when the API restarts and is not reloaded from PostgreSQL: the heatmap then stays empty until new calls are scored. Older calls remain in the database."
          />
          <AdvantageRow
            title="No router library in the frontend"
            description="The dashboard has few pages, so a single state variable covers navigation. The cost is that pages have no address of their own: they cannot be bookmarked, and the browser's Back button does not move between them."
          />
          <AdvantageRow
            title="Prompt hash logging in llm_prompt_audits"
            description="Each scored call stores SHA-256 hashes of the prompt and response, with the model and prompt version. While the transcript is kept, the prompt can be rebuilt and checked against its hash. The prompt text itself is not stored, because it contains the transcript."
          />
          <AdvantageRow
            title="TimescaleDB for scores over time"
            description="Scores are stored in a hypertable, which TimescaleDB splits by scoring date. This suits queries over a period, with no change to the SQL. The other tables are ordinary PostgreSQL tables."
          />
        </div>
      </Card>

      {/* Repo layout */}
      <Card>
        <SectionLabel>Repository Layout</SectionLabel>
        <H2>Monorepo structure</H2>
        <pre
          style={{
            fontFamily: "'Courier New', Courier, monospace",
            fontSize: 12,
            lineHeight: 1.7,
            color: 'var(--dark)',
            backgroundColor: 'var(--light)',
            borderRadius: 8,
            padding: '20px 24px',
            overflowX: 'auto',
            margin: '16px 0 0',
          }}
        >
          {`Ethical_Sales_Oracle/
├── api/                      Express API + Socket.io server
│   └── src/
│       ├── db/               PostgreSQL query modules
│       ├── kafka/            Consumer that feeds in-memory store
│       ├── middleware/       JWT auth + Prometheus metrics
│       ├── routes/           /api/calls  /api/feedback  /api/reviews
│       └── store/            In-memory call + alert store
├── dashboard/                React 18 + Vite frontend
│   └── src/
│       ├── auth/             Auth0 context + demo token
│       ├── components/       Nav, RiskHeatmap, AlertFeed, …
│       ├── hooks/            useRiskStream, useCallDetail
│       └── pages/            Dashboard, CallDetail, ReviewPage, …
├── services/
│   ├── ingestion/            Audio chunker → Kafka
│   ├── stt/                  Whisper and Azure clients
│   ├── diarization/          Speaker labels
│   ├── nlp-engine/           Rules, PII redaction, LLM scoring
│   ├── risk-scorer/          Final score and publishing
│   └── shared/               Logging, retention, review sampling
├── analytics/                dbt reporting models
├── infra/
│   ├── airflow/dags/         eso_stt_v1  eso_llm_rescore_v1  …
│   ├── docker/               Compose, monitoring, SQL schema
│   ├── k8s/                  Draft Kubernetes files
│   ├── kafka/                Topic definitions
│   ├── monitoring/           Prometheus rules + Grafana dashboards
│   └── vault/                Vault policy (least-privilege)
├── compose.yml               Single-command dev stack
└── planning/                 BRAND.md  CLAUDE.md  PLAN.md`}
        </pre>
      </Card>
    </div>
  );
}

// ── Page shell ───────────────────────────────────────────────────────────────

type View = 'business' | 'engineering';

export function InfoPage() {
  const [view, setView] = useState<View>('business');

  const tabBase: React.CSSProperties = {
    fontFamily: 'var(--fb)',
    fontSize: 9,
    fontWeight: 600,
    letterSpacing: '2px',
    textTransform: 'uppercase',
    padding: '7px 18px',
    borderRadius: 6,
    cursor: 'pointer',
    border: 'none',
    transition: 'background-color 0.15s, color 0.15s',
  };

  const tabActive: React.CSSProperties = {
    backgroundColor: 'var(--gold)',
    color: 'var(--dark)',
  };

  const tabInactive: React.CSSProperties = {
    backgroundColor: 'transparent',
    color: 'rgba(255,255,255,0.45)',
    border: '1px solid rgba(255,255,255,0.2)',
  };

  return (
    <main id="main-content">
      {/* ── Hero header — matches Dashboard hero exactly ─────────────────── */}
      <header
        style={{
          backgroundColor: 'var(--primary)',
          backgroundImage: `
            linear-gradient(rgba(255,255,255,.025) 1px, transparent 1px),
            linear-gradient(90deg, rgba(255,255,255,.025) 1px, transparent 1px)
          `,
          backgroundSize: '48px 48px',
          padding: '40px 48px 36px',
        }}
      >
        <div style={{ maxWidth: 1100, margin: '0 auto' }}>
          <p
            aria-hidden="true"
            style={{
              fontFamily: 'var(--fb)',
              fontSize: 9,
              fontWeight: 700,
              letterSpacing: '4px',
              textTransform: 'uppercase',
              color: 'rgba(255,255,255,0.35)',
              marginBottom: 10,
            }}
          >
            Ethical Sales Oracle
          </p>
          <h1
            style={{
              fontFamily: "'Fraunces', Georgia, serif",
              fontSize: 30,
              fontWeight: 300,
              color: '#ffffff',
              lineHeight: 1.3,
              maxWidth: 680,
              marginBottom: 24,
            }}
          >
            System <em style={{ fontStyle: 'italic', color: 'var(--gold-light)' }}>overview</em>
          </h1>

          {/* View toggle — occupies the KPI row position */}
          <div
            role="tablist"
            aria-label="Info view selector"
            style={{ display: 'inline-flex', gap: 8 }}
          >
            <button
              role="tab"
              aria-selected={view === 'business'}
              onClick={() => setView('business')}
              style={
                view === 'business' ? { ...tabBase, ...tabActive } : { ...tabBase, ...tabInactive }
              }
            >
              Business View
            </button>
            <button
              role="tab"
              aria-selected={view === 'engineering'}
              onClick={() => setView('engineering')}
              style={
                view === 'engineering'
                  ? { ...tabBase, ...tabActive }
                  : { ...tabBase, ...tabInactive }
              }
            >
              Engineering View
            </button>
          </div>
        </div>
      </header>

      {/* ── Content ──────────────────────────────────────────────────────── */}
      <div
        style={{
          backgroundColor: 'var(--light)',
          padding: '40px 48px 80px',
        }}
      >
        <div style={{ maxWidth: 1100, margin: '0 auto' }}>
          {view === 'business' ? <BusinessView /> : <EngineeringView />}
        </div>
      </div>

      {/* ── Footer — matches Dashboard footer ────────────────────────────── */}
      <footer
        style={{
          backgroundColor: 'var(--primary)',
          padding: '20px 48px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontFamily: 'var(--fb)',
          fontSize: 9,
          letterSpacing: '3px',
          textTransform: 'uppercase',
          color: 'rgba(255,255,255,0.4)',
        }}
      >
        <span>OPB · Ethical Sales Oracle · System Overview</span>
        <span>
          {new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long' }).toUpperCase()}
        </span>
      </footer>
    </main>
  );
}
