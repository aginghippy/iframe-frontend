/**
 * ai_avatar
 * Frontend controller for LiveKit WebRTC audio and WebSocket orchestration
 */
var ai_avatar = function() {
  // ============================================================
  // PRIVATE MODULE VARIABLES
  // ============================================================
  let audioUnlocked = false;
  let audioContext;
  let assistantAudioEl = null;
  let micTrack = null; // to mute and unmute mic

  const Config = {
    //WS_URL: "wss://ai-avatar-dev.visuel.ly/ws",
    WS_URL: "ws://localhost:8000/ws",
    LIVEKIT_URL: "wss://visuelly-u9iiuubx.livekit.cloud"
  };

  const State = {
    mode: "idle",
    ws: null,
    room: null,
    liveKitToken: null,
    voiceStarted: false,
    audioBlockedPromptShown: false
  };
  const Perf = {
      turnId: 0,
      marks: {},
      backendTurnStartTs: null,
      mark(label) {
        this.marks[label] = performance.now();
        console.log(`[PERF] ${label}: ${this.marks[label].toFixed(1)}ms`);
      },
      diff(a, b) {
        if (this.marks[a] && this.marks[b]) {
          const d = this.marks[b] - this.marks[a];
          console.log(`[PERF] ${a} → ${b}: ${d.toFixed(1)}ms`);
          return d;
        }
      },
      reset() {
        this.turnId += 1;
        this.marks = {};
        console.log(`\n[PERF] ===== TURN ${this.turnId} =====`);
      }
  };


  // ============================================================
  // PUBLIC API (matching your format)
  // ============================================================
  return {
    // WebSocket submodule
    ws: {
      init() {
        try {
          State.ws = new WebSocket(Config.WS_URL);
          State.ws.onopen = () => { console.log("[WS] connected"); };
          State.ws.onclose = () => { console.log("[WS] disconnected"); };
          State.ws.onmessage = this.onMessage;
        } catch(e) { console.error("ws.init error:", e.message + ' ' + e.stack); }
      },

      send(payload) {
        try {
          State.ws.send(JSON.stringify(payload));
        } catch(e) { console.error("ws.send error:", e.message + ' ' + e.stack); }
      },

      onMessage(event) {
        try {
          const msg = JSON.parse(event.data);
          console.log("[WS] received:", msg);

          switch (msg.type) {
            case "assistant_text":
              ai_avatar.user_xface.renderLMMResponse(msg.content);
              console.log("[WS] assistant text role:", msg.meta.role);
              break;
            case "livekit_token":
              ai_avatar.livekit_xface.connect(msg.token);
              break;
            case "assistant_done":
              console.log('[TURN] assistant_done received → resetting perf');
              Perf.reset();
              break;
            case "user_idle_disconnect_audio":
              console.log('user idle - disconnecting audio');
              ai_avatar.user_xface.renderLMMResponse(msg.content);
              ai_avatar.livekit_xface.disconnect();
              State.voiceStarted = false;
              State.mode = "text"; // still allow for text response
              break;
            case "first_user_speech":
              const backendTs = parseFloat(msg.timestamp); // seconds (perf_counter)
              const frontendNow = performance.now();
              //console.log(`[PERF] first_user_speech ACK — backend_ts=${backendTs}`);
              Perf.backendTurnStartTs = backendTs;
              Perf.marks.turn_start = frontendNow;
              console.log(`[PERF][TURN ${Perf.turnId}] turn_start (frontend receipt): ${frontendNow.toFixed(1)}ms`)
              Perf.reset();
              Perf.mark("turn_start");
              break;
            case "first_tts_audio":
              // already recorded for this turn
              if (Perf.marks.first_tts_audio) return;
              Perf.mark("first_tts_audio");
              if (Perf.marks.turn_start) {
                const latency =Perf.marks.first_tts_audio - Perf.marks.turn_start;
                console.log(
                 `[PERF][TURN ${Perf.turnId}] TRUE latency (first_user_speech ACK → first TTS audio): ${latency.toFixed(1)}ms`
                );
              } else {
                console.warn(`[PERF][TURN ${Perf.turnId}] first_tts_audio received before turn_start`);
              }
              break;
            default:
              console.warn("[WS] unhandled message", msg);
          }
        } catch(e) { console.error("ws.onMessage error:", e.message + ' ' + e.stack); }
      }
    },

    // LiveKit submodule
    livekit_xface: {
      async connect(token) {
        try {
          State.liveKitToken = token;

          State.room = new LivekitClient.Room({
            adaptiveStream: true,
            dynacast: true,
            autoSubscribe: true
          });

          // Register event handlers BEFORE connecting
          State.room.on("trackPublished", (publication, participant) => {
            alert("[DEBUG-1] Track published by: " + participant.identity + ", kind: " + publication.kind);
            console.log("[DEBUG-1] Track published by: " + participant.identity + ", kind: " + publication.kind);
          });

          State.room.on("trackSubscribed", this.onTrackSubscribed);

          // Connect to room
          await State.room.connect(Config.LIVEKIT_URL, token);

          // Publish mic - will
          micTrack = await LivekitClient.createLocalAudioTrack();
          await State.room.localParticipant.publishTrack(micTrack);
          alert("[DEBUG-3] Mic track created");
          console.log("[DEBUG-3] Mic track created");

        } catch(e) { console.error("livekit_xface.connect error:", e.message + ' ' + e.stack); }
      },

      onTrackSubscribed(track) {
        try {
          if (track.kind === "audio") {
            alert("[DEBUG-2] assistant track attached");
            console.log("[DEBUG-2] assistant track attached");
            track.attach(assistantAudioEl);

            assistantAudioEl.play().then(() => {
              /*if (!Perf.marks.first_tts_audio && Perf.marks.turn_start) {
                Perf.mark("first_tts_audio");
                const latency = Perf.marks.first_tts_audio - Perf.marks.turn_start;
                console.log(`[PERF] TRUE latency (first_user_speech ACK → first TTS audio): ${latency.toFixed(1)}ms`);
              }*/
              console.log("[AUDIO] Playing successfully");
            }).catch(e => {
              console.log("[AUDIO] Playback blocked:", e.name);

              if (!State.audioBlockedPromptShown) {
                State.audioBlockedPromptShown = true;
                ai_avatar.user_xface.showAudioUnmutePrompt();
              }
            });
          } else {
            alert("[DEBUG] NOT audio track, kind: " + track.kind);
          }
        } catch(e) { console.error("livekit_xface.onTrackSubscribed error:", e.message + ' ' + e.stack); }
      },

      async disconnect() {
        try {
          if (!State.room) return;

          console.log("[LIVEKIT] disconnecting room");

          // Stop mic track only (local)
          /*State.room.localParticipant.tracks.forEach(pub => {
            pub.track?.stop();
          });*/

          await State.room.disconnect();

          State.room = null;
          State.liveKitToken = null;
          State.voiceStarted = false;

          console.log("[LIVEKIT] disconnected cleanly");
        } catch (e) {
          console.error("livekit_xface.disconnect error:", e);
        }
      }

    },

    // Turn Manager submodule
    TurnManager: {
      // backend does not use or need this
      

      sendTextTurn(text) {
        try {
          State.mode = "text";
          ai_avatar.ws.send({
            type: "human_text_message",
            content: text,
            company_id: 'OROixHy35AFeMm',
            campaign_id: 'dhceIcIfhQQOpz'
          });
          console.log("[TURN] text sent");
        } catch(e) { console.error("TurnManager.sendTextTurn error:", e.message + ' ' + e.stack); }
      }
    },

    // User Interface submodule
    user_xface: {
      init() {
        try {
          // Create audio element
          assistantAudioEl = document.createElement("audio");
          assistantAudioEl.autoplay = true;
          assistantAudioEl.playsInline = true;
          assistantAudioEl.muted = false;
          assistantAudioEl.volume = 1.0;
          document.body.appendChild(assistantAudioEl);
          document.getElementById("startMicBtn").onclick = () => this.aiwidgetact();


          // Send text button handler
          document.getElementById("sendTextBtn").onclick = () => {
            const el = document.getElementById("textInput");
            const text = el.value.trim();
            if (!text) return;

            ai_avatar.TurnManager.sendTextTurn(text);
            el.value = "";
          };

        } catch(e) { console.error("user_xface.init error:", e.message + ' ' + e.stack); }
      },
      setMicState(state) {
        const btn = document.getElementById("startMicBtn");
        if (!btn) return;
        btn.classList.remove("idle", "activating", "listening");
        btn.classList.add(state);
      },
      
    /*  async aiwidgetact() {
                this.setMicState("activating");
                console.log("[user_xface] Start Mic clicked");

                if (!audioContext) {
                  audioContext = new (window.AudioContext || window.webkitAudioContext)();
                }

                if (audioContext.state === "suspended") {
                  await audioContext.resume();
                }

                if (!audioUnlocked) {
                  const buffer = audioContext.createBuffer(1, 1, 22050);
                  const source = audioContext.createBufferSource();
                  source.buffer = buffer;
                  source.connect(audioContext.destination);
                  source.start(0);
                  audioUnlocked = true;
                  console.log("[user_xface] unlocked");
                } else {
                  console.log("[user_xface] already unlocked");
                }

                if (!State.voiceStarted) {
                  console.log("[user_xface] start_voice sent (first time)");
                  ai_avatar.ws.send({ type: "start_voice",company_id: 'OROixHy35AFeMm', campaign_id: 'dhceIcIfhQQOpz' });
                  State.voiceStarted = true;
                  State.mode = "voice";
                } else {
                  console.log("[user_xface] start_voice ignored (already active)");
                }
                
      },*/

      renderLMMResponse(text) {
        try {
          const log = document.getElementById("assistantText");
          if (!log) return;

          const p = document.createElement("p");
          p.textContent = text;
          log.appendChild(p);
        } catch(e) { console.error("user_xface.renderLMMResponse error:", e.message + ' ' + e.stack); }
      },

      showAudioUnmutePrompt() {
        try {
          const overlay = document.createElement('div');
          overlay.id = 'audio-unmute-overlay';
          overlay.style.cssText = `
            position: fixed;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
            background: rgba(0,0,0,0.8);
            display: flex;
            align-items: center;
            justify-content: center;
            z-index: 9999;
          `;

          const prompt = document.createElement('div');
          prompt.style.cssText = `
            background: white;
            padding: 30px;
            border-radius: 12px;
            text-align: center;
            max-width: 300px;
          `;

          prompt.innerHTML = `
            <h3 style="margin-top: 0;">🔊 Audio Blocked</h3>
            <p>Tap below to unmute audio</p>
            <button id="unmute-btn" style="
              padding: 12px 24px;
              font-size: 16px;
              background: #4CAF50;
              color: white;
              border: none;
              border-radius: 8px;
              cursor: pointer;
            ">Unmute Audio</button>
          `;

          overlay.appendChild(prompt);
          document.body.appendChild(overlay);

          document.getElementById('unmute-btn').onclick = () => {
            assistantAudioEl.play().then(() => {
              console.log("[AUDIO] Resumed after user interaction");
              overlay.remove();
            }).catch(e => {
              console.error("[AUDIO] Still blocked:", e);
              alert("Please check your browser audio settings");
            });
          };

        } catch(e) { console.error("user_xface.showAudioUnmutePrompt error:", e.message + ' ' + e.stack); }
      }
    },

    // Main init
    init() {
      try {
        this.ws.init();
        this.user_xface.init();
      } catch(e) { console.error("ai_avatar.init error:", e.message + ' ' + e.stack); }
    }
  };
}();

// ============================================================
// APP START - initiate websocket - and 
// ============================================================
ai_avatar.init();