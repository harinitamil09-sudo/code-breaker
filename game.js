(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const newGameBtn = document.getElementById("newGameBtn");
  const restartBtn = document.getElementById("restartBtn");
  const soundToggle = document.getElementById("soundToggle");
  const hudLevel = document.getElementById("hudLevel");
  const hudScore = document.getElementById("hudScore");
  const hudTimer = document.getElementById("hudTimer");
  const hudSystems = document.getElementById("hudSystems");
  const logicPanelBtn = document.getElementById("logicPanelBtn");
  const logicModal = document.getElementById("logicModal");
  const closeLogicBtn = document.getElementById("closeLogicBtn");
  const logicPrompt = document.getElementById("logicPrompt");
  const logicOptions = document.getElementById("logicOptions");
  const logicFeedback = document.getElementById("logicFeedback");

  // Logical canvas dimensions (scaled for HiDPI)
  const WIDTH = 520;
  const HEIGHT = 720;

  const CODE_LENGTH = 4;
  const MAX_ROWS = 10;

  const COLORS = [
    { id: 0, name: "Crimson", hex: "#ef4444", glow: "rgba(239, 68, 68, 0.45)", label: "1" },
    { id: 1, name: "Cyan", hex: "#06b6d4", glow: "rgba(6, 182, 212, 0.45)", label: "2" },
    { id: 2, name: "Amber", hex: "#f59e0b", glow: "rgba(245, 158, 11, 0.45)", label: "3" },
    { id: 3, name: "Emerald", hex: "#10b981", glow: "rgba(16, 185, 129, 0.45)", label: "4" },
    { id: 4, name: "Violet", hex: "#8b5cf6", glow: "rgba(139, 92, 246, 0.45)", label: "5" },
    { id: 5, name: "Magenta", hex: "#ec4899", glow: "rgba(236, 72, 153, 0.45)", label: "6" }
  ];

  // Layout constants
  const BOARD_X = 28;
  const SECRET_Y = 22;
  const ROW_START_Y = 92;
  const ROW_HEIGHT = 48;
  const PEG_RADIUS = 16;
  const PEG_GAP = 54;
  const PEGS_START_X = BOARD_X + 68;
  const FEEDBACK_X = PEGS_START_X + CODE_LENGTH * PEG_GAP + 24;
  const PALETTE_Y = 602;
  const SUBMIT_BTN = { x: 356, y: 656, w: 136, h: 42 };
  const CLEAR_BTN = { x: 28, y: 656, w: 108, h: 42 };

  // Audio state
  let soundEnabled = true;
  let audioCtx = null;

  function playTone(freq, duration = 0.08, type = "sine", volume = 0.08) {
    if (!soundEnabled) return;
    if (!audioCtx) {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      audioCtx = new AudioContext();
    }
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gain.gain.setValueAtTime(volume, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
  }

  // Game state
  let secretCode = [];
  let guesses = [];
  let feedbacks = [];
  let currentGuess = [null, null, null, null];
  let activeRow = 0;
  let selectedSlot = 0;
  let gameState = "playing"; // "playing" | "won" | "lost"
  let hoverTarget = null;
  let particles = [];
  let pulseTime = 0;
  let currentLevel = 1;
  let logicNodesUnlocked = 0;
  let requiredNodes = 1;
  let level2TimeLeft = 90;
  let score = 0;

  function updateHUD() {
    hudLevel.textContent = String(currentLevel);
    hudScore.textContent = String(score);
    hudTimer.textContent = currentLevel === 2 ? `${Math.ceil(level2TimeLeft)}s` : "--";
    hudTimer.style.color = currentLevel === 2 && level2TimeLeft <= 15 ? "#f87171" : "var(--accent)";
    hudSystems.textContent = `${logicNodesUnlocked}/${requiredNodes}`;
  }

  function updateScore(points) {
    score += points;
    updateHUD();
  }

  // Player character (Cyber-Drone)
  const player = {
    x: PEGS_START_X,
    y: ROW_START_Y + 4,
    speed: 240,
    facing: 1,
    beamTimer: 0,
    beamColor: "#38bdf8"
  };

  const keys = {
    left: false,
    right: false,
    up: false,
    down: false
  };

  function updatePlayer(dt) {
    if (gameState !== "playing") return;

    let mx = 0;
    let my = 0;
    if (keys.left) mx -= 1;
    if (keys.right) mx += 1;
    if (keys.up) my -= 1;
    if (keys.down) my += 1;

    if (mx !== 0 || my !== 0) {
      const len = Math.hypot(mx, my);
      mx /= len;
      my /= len;

      if (mx !== 0) player.facing = mx > 0 ? 1 : -1;

      player.x += mx * player.speed * dt;
      player.y += my * player.speed * dt;

      // Clamp within playing area
      player.x = Math.max(BOARD_X + 20, Math.min(WIDTH - BOARD_X - 20, player.x));
      player.y = Math.max(ROW_START_Y - 10, Math.min(PALETTE_Y - 36, player.y));

      // Level 2 moving obstacle collision
      if (currentLevel === 2) {
        const obstacles = getLevel2Obstacles();
        for (const obs of obstacles) {
          if (
            player.x + 12 > obs.x &&
            player.x - 12 < obs.x + obs.w &&
            player.y + 8 > obs.y &&
            player.y - 26 < obs.y + obs.h
          ) {
            player.x -= mx * player.speed * dt * 1.4;
            player.y -= my * player.speed * dt * 1.4;
            playTone(140, 0.05, "square", 0.03);
          }
        }
      }

      // Snap selectedSlot to nearest peg column
      const nearest = Math.round((player.x - PEGS_START_X) / PEG_GAP);
      selectedSlot = Math.max(0, Math.min(CODE_LENGTH - 1, nearest));
    }
  }

  function setupHiDPI() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = WIDTH * dpr;
    canvas.height = HEIGHT * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function generateSecret() {
    return Array.from({ length: CODE_LENGTH }, () =>
      Math.floor(Math.random() * COLORS.length)
    );
  }

  function resetGame(level = 1) {
    currentLevel = level;
    if (level === 1) {
      score = 0;
    }
    requiredNodes = currentLevel === 2 ? 2 : 1;
    secretCode = generateSecret();
    guesses = Array.from({ length: MAX_ROWS }, () => [null, null, null, null]);
    feedbacks = Array.from({ length: MAX_ROWS }, () => ({ exact: 0, partial: 0 }));
    currentGuess = [null, null, null, null];
    activeRow = 0;
    selectedSlot = 0;
    gameState = "playing";
    logicNodesUnlocked = 0;
    level2TimeLeft = 90;
    particles = [];
    player.x = PEGS_START_X;
    player.y = ROW_START_Y + 4;
    updateHUD();
    playTone(440, 0.09, "triangle", 0.06);
  }

  function evaluateGuess(guess, secret) {
    let exact = 0;
    let partial = 0;
    const secretUsed = [false, false, false, false];
    const guessUsed = [false, false, false, false];

    for (let i = 0; i < CODE_LENGTH; i++) {
      if (guess[i] === secret[i]) {
        exact++;
        secretUsed[i] = true;
        guessUsed[i] = true;
      }
    }

    for (let i = 0; i < CODE_LENGTH; i++) {
      if (guessUsed[i]) continue;
      for (let j = 0; j < CODE_LENGTH; j++) {
        if (!secretUsed[j] && guess[i] === secret[j]) {
          partial++;
          secretUsed[j] = true;
          break;
        }
      }
    }

    return { exact, partial };
  }

  function placeColor(colorId) {
    if (gameState !== "playing") return;
    currentGuess[selectedSlot] = colorId;
    guesses[activeRow] = [...currentGuess];
    player.beamTimer = 0.18;
    player.beamColor = COLORS[colorId].hex;
    playTone(320 + colorId * 55, 0.07, "sine", 0.07);

    // Advance to next empty slot if available
    const nextEmpty = currentGuess.findIndex((c, idx) => c === null && idx > selectedSlot);
    if (nextEmpty !== -1) {
      selectedSlot = nextEmpty;
    } else {
      const anyEmpty = currentGuess.findIndex((c) => c === null);
      if (anyEmpty !== -1) {
        selectedSlot = anyEmpty;
      } else if (selectedSlot < CODE_LENGTH - 1) {
        selectedSlot++;
      }
    }
  }

  function clearSlot(slotIndex = selectedSlot) {
    if (gameState !== "playing") return;
    if (currentGuess[slotIndex] !== null) {
      currentGuess[slotIndex] = null;
      guesses[activeRow] = [...currentGuess];
      selectedSlot = slotIndex;
      playTone(220, 0.06, "sine", 0.05);
    } else if (slotIndex > 0) {
      selectedSlot = slotIndex - 1;
      currentGuess[selectedSlot] = null;
      guesses[activeRow] = [...currentGuess];
      playTone(220, 0.06, "sine", 0.05);
    }
  }

  function clearRow() {
    if (gameState !== "playing") return;
    currentGuess = [null, null, null, null];
    guesses[activeRow] = [...currentGuess];
    selectedSlot = 0;
    playTone(190, 0.08, "sawtooth", 0.04);
  }

  function spawnWinParticles() {
    for (let i = 0; i < 65; i++) {
      const color = COLORS[Math.floor(Math.random() * COLORS.length)].hex;
      particles.push({
        x: WIDTH / 2 + (Math.random() - 0.5) * 180,
        y: 120 + Math.random() * 80,
        vx: (Math.random() - 0.5) * 6,
        vy: (Math.random() - 1.2) * 6,
        size: 3 + Math.random() * 4,
        color,
        life: 1
      });
    }
  }

  function submitGuess() {
    if (gameState !== "playing") return;
    if (currentGuess.some((c) => c === null)) {
      playTone(150, 0.12, "square", 0.05);
      return;
    }

    const result = evaluateGuess(currentGuess, secretCode);
    feedbacks[activeRow] = result;

    if (result.exact === CODE_LENGTH) {
      gameState = "won";
      const remainingTriesBonus = (MAX_ROWS - 1 - activeRow) * 50;
      const timeBonus = currentLevel === 2 ? Math.ceil(level2TimeLeft) * 5 : 0;
      updateScore(500 + remainingTriesBonus + timeBonus);
      spawnWinParticles();
      playTone(523.25, 0.12, "triangle", 0.08);
      setTimeout(() => playTone(659.25, 0.12, "triangle", 0.08), 110);
      setTimeout(() => playTone(783.99, 0.24, "triangle", 0.09), 220);
      return;
    }

    if (activeRow === MAX_ROWS - 1) {
      gameState = "lost";
      playTone(220, 0.18, "sawtooth", 0.07);
      setTimeout(() => playTone(165, 0.28, "sawtooth", 0.07), 160);
      return;
    }

    activeRow++;
    currentGuess = [null, null, null, null];
    selectedSlot = 0;
    playTone(420, 0.08, "triangle", 0.06);
  }

  // Drawing helpers
  function drawRoundedRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  function drawPeg(x, y, radius, colorId, isSelected = false, isGhost = false) {
    ctx.save();
    if (colorId === null) {
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fillStyle = "#0f172a";
      ctx.fill();
      ctx.lineWidth = isSelected ? 2.5 : 1.5;
      ctx.strokeStyle = isSelected
        ? `rgba(56, 189, 248, ${0.65 + 0.35 * Math.sin(pulseTime * 5)})`
        : "#243154";
      ctx.stroke();
      ctx.restore();
      return;
    }

    const color = COLORS[colorId];
    if (!isGhost) {
      ctx.shadowColor = color.glow;
      ctx.shadowBlur = 12;
    }

    const grad = ctx.createRadialGradient(
      x - radius * 0.3,
      y - radius * 0.3,
      radius * 0.15,
      x,
      y,
      radius
    );
    grad.addColorStop(0, "#ffffff");
    grad.addColorStop(0.28, color.hex);
    grad.addColorStop(1, "#0f172a");

    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();

    if (isSelected) {
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = "#f8fafc";
      ctx.stroke();
    }

    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(255, 255, 255, 0.9)";
    ctx.font = "bold 12px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(color.label, x, y + 1);
    ctx.restore();
  }

  function drawFeedbackGrid(x, y, feedback) {
    const positions = [
      [x, y - 8],
      [x + 18, y - 8],
      [x, y + 10],
      [x + 18, y + 10]
    ];

    let idx = 0;
    for (let i = 0; i < feedback.exact; i++) {
      const [px, py] = positions[idx++];
      ctx.beginPath();
      ctx.arc(px, py, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = "#22c55e";
      ctx.fill();
    }
    for (let i = 0; i < feedback.partial; i++) {
      const [px, py] = positions[idx++];
      ctx.beginPath();
      ctx.arc(px, py, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = "#facc15";
      ctx.fill();
    }
    while (idx < CODE_LENGTH) {
      const [px, py] = positions[idx++];
      ctx.beginPath();
      ctx.arc(px, py, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = "#1e293b";
      ctx.fill();
    }
  }

  function drawSecretBar() {
    drawRoundedRect(BOARD_X, SECRET_Y, WIDTH - BOARD_X * 2, 54, 10);
    ctx.fillStyle = "#111a33";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = gameState === "won" ? "#22c55e" : gameState === "lost" ? "#ef4444" : "#243154";
    ctx.stroke();

    ctx.fillStyle = "#94a3b8";
    ctx.font = "bold 11px Segoe UI, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText("CIPHER", BOARD_X + 14, SECRET_Y + 27);

    const revealed = gameState !== "playing";
    for (let i = 0; i < CODE_LENGTH; i++) {
      const px = PEGS_START_X + i * PEG_GAP;
      const py = SECRET_Y + 27;
      if (revealed) {
        drawPeg(px, py, PEG_RADIUS, secretCode[i]);
      } else {
        ctx.beginPath();
        ctx.arc(px, py, PEG_RADIUS, 0, Math.PI * 2);
        ctx.fillStyle = "#0b1224";
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = "#2b3b63";
        ctx.stroke();
        ctx.fillStyle = "#475569";
        ctx.font = "bold 14px Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("?", px, py + 1);
      }
    }

    // Status badge
    ctx.textAlign = "right";
    ctx.font = "bold 11px Segoe UI, sans-serif";
    const allNodes = logicNodesUnlocked >= requiredNodes;
    if (gameState === "won") {
      ctx.fillStyle = "#4ade80";
      ctx.fillText(allNodes ? `LVL ${currentLevel} COMPLETE!` : "CIPHER CRACKED!", WIDTH - BOARD_X - 16, SECRET_Y + 27);
    } else if (gameState === "lost") {
      ctx.fillStyle = "#f87171";
      ctx.fillText("LOCKED", WIDTH - BOARD_X - 16, SECRET_Y + 27);
    } else {
      const timeTag = currentLevel === 2 ? ` • ${Math.ceil(level2TimeLeft)}s` : "";
      ctx.fillStyle = currentLevel === 2 && level2TimeLeft <= 15 ? "#f87171" : currentLevel === 2 ? "#f59e0b" : "#38bdf8";
      ctx.fillText(`LVL ${currentLevel} • NODE ${logicNodesUnlocked}/${requiredNodes} • ${activeRow + 1}/${MAX_ROWS}${timeTag}`, WIDTH - BOARD_X - 16, SECRET_Y + 27);
    }
  }

  function drawBoardRows() {
    for (let r = 0; r < MAX_ROWS; r++) {
      const y = ROW_START_Y + r * ROW_HEIGHT;
      const isActive = r === activeRow && gameState === "playing";

      drawRoundedRect(BOARD_X, y, WIDTH - BOARD_X * 2, ROW_HEIGHT - 6, 8);
      ctx.fillStyle = isActive ? "rgba(56, 189, 248, 0.08)" : "rgba(17, 26, 51, 0.55)";
      ctx.fill();
      ctx.lineWidth = isActive ? 1.5 : 1;
      ctx.strokeStyle = isActive ? "rgba(56, 189, 248, 0.5)" : "#1e2947";
      ctx.stroke();

      // Row number
      ctx.fillStyle = isActive ? "#38bdf8" : "#64748b";
      ctx.font = "bold 12px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(r + 1).padStart(2, "0"), BOARD_X + 24, y + (ROW_HEIGHT - 6) / 2);

      // Pegs
      for (let c = 0; c < CODE_LENGTH; c++) {
        const px = PEGS_START_X + c * PEG_GAP;
        const py = y + (ROW_HEIGHT - 6) / 2;
        const isSelected = isActive && c === selectedSlot;
        drawPeg(px, py, PEG_RADIUS, guesses[r][c], isSelected);
      }

      // Feedback
      drawFeedbackGrid(FEEDBACK_X, y + (ROW_HEIGHT - 6) / 2, feedbacks[r]);
    }
  }

  function drawPaletteAndControls() {
    // Palette bar
    drawRoundedRect(BOARD_X, PALETTE_Y - 26, WIDTH - BOARD_X * 2, 54, 10);
    ctx.fillStyle = "#111a33";
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = "#243154";
    ctx.stroke();

    const spacing = 68;
    const startX = WIDTH / 2 - ((COLORS.length - 1) * spacing) / 2;

    for (let i = 0; i < COLORS.length; i++) {
      const px = startX + i * spacing;
      const py = PALETTE_Y;
      const isHovered = hoverTarget?.type === "palette" && hoverTarget.index === i;
      drawPeg(px, py, isHovered ? 20 : 18, i, isHovered);
    }

    // Clear button
    const clearHover = hoverTarget?.type === "clear";
    drawRoundedRect(CLEAR_BTN.x, CLEAR_BTN.y, CLEAR_BTN.w, CLEAR_BTN.h, 8);
    ctx.fillStyle = clearHover ? "#1e293b" : "#111a33";
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#334155";
    ctx.stroke();
    ctx.fillStyle = "#cbd5e1";
    ctx.font = "bold 13px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("CLEAR", CLEAR_BTN.x + CLEAR_BTN.w / 2, CLEAR_BTN.y + CLEAR_BTN.h / 2);

    // Submit button
    const ready = gameState === "playing" && currentGuess.every((c) => c !== null);
    const submitHover = hoverTarget?.type === "submit";
    drawRoundedRect(SUBMIT_BTN.x, SUBMIT_BTN.y, SUBMIT_BTN.w, SUBMIT_BTN.h, 8);
    ctx.fillStyle = ready ? (submitHover ? "#7dd3fc" : "#38bdf8") : "#1e293b";
    ctx.fill();
    ctx.fillStyle = ready ? "#061224" : "#64748b";
    ctx.font = "bold 13px Segoe UI, sans-serif";
    ctx.fillText("SUBMIT", SUBMIT_BTN.x + SUBMIT_BTN.w / 2, SUBMIT_BTN.y + SUBMIT_BTN.h / 2);
  }

  function drawParticles() {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.14;
      p.life -= 0.015;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.globalAlpha = p.life;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, p.size, p.size);
      ctx.restore();
    }
  }

  function drawUnlockBanner() {
    if (gameState !== "won") return;
    ctx.save();
    ctx.fillStyle = "rgba(6, 11, 24, 0.86)";
    ctx.strokeStyle = "#22c55e";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(70, 260, WIDTH - 140, 110, 14);
    ctx.fill();
    ctx.stroke();

    const allNodes = logicNodesUnlocked >= requiredNodes;
    ctx.fillStyle = "#4ade80";
    ctx.font = "bold 20px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      allNodes ? `LEVEL ${currentLevel} COMPLETE!` : "SYSTEM UNLOCKED",
      WIDTH / 2,
      298
    );

    ctx.fillStyle = "#cbd5e1";
    ctx.font = "13px Segoe UI, sans-serif";
    ctx.fillText(
      allNodes
        ? `All systems unlocked in ${activeRow + 1} / ${MAX_ROWS} tries`
        : `Cipher cracked! (Hack ${requiredNodes} Code Panel${requiredNodes > 1 ? "s" : ""} for 100%)`,
      WIDTH / 2,
      330
    );
    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold 12px Segoe UI, sans-serif";
    ctx.fillText(
      currentLevel === 1 && allNodes ? "Click 'New Game' for Level 2" : "Click 'New Game' to play again",
      WIDTH / 2,
      352
    );
    ctx.restore();
  }

  function drawLockBanner() {
    if (gameState !== "lost") return;
    ctx.save();
    ctx.fillStyle = "rgba(6, 11, 24, 0.88)";
    ctx.strokeStyle = "#ef4444";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(70, 260, WIDTH - 140, 110, 14);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#f87171";
    ctx.font = "bold 20px Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("ACCESS DENIED", WIDTH / 2, 296);

    ctx.fillStyle = "#cbd5e1";
    ctx.font = "13px Segoe UI, sans-serif";
    const reason = currentLevel === 2 && level2TimeLeft <= 0
      ? "Time expired — system locked"
      : "Wrong code — all 10 attempts used";
    ctx.fillText(reason, WIDTH / 2, 326);
    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold 12px Segoe UI, sans-serif";
    ctx.fillText("Click 'New Game' or press Enter to retry", WIDTH / 2, 350);
    ctx.restore();
  }

  function getLevel2Obstacles() {
    if (currentLevel !== 2) return [];
    const shift1 = Math.sin(pulseTime * 1.6) * 115;
    const shift2 = Math.cos(pulseTime * 1.3) * 115;
    return [
      { x: WIDTH / 2 - 70 + shift1, y: 235, w: 140, h: 10 },
      { x: WIDTH / 2 - 70 + shift2, y: 385, w: 140, h: 10 }
    ];
  }

  function drawObstacles() {
    const obstacles = getLevel2Obstacles();
    if (!obstacles.length) return;
    ctx.save();
    for (const obs of obstacles) {
      ctx.shadowColor = "rgba(239, 68, 68, 0.7)";
      ctx.shadowBlur = 10;
      ctx.fillStyle = "rgba(239, 68, 68, 0.85)";
      ctx.strokeStyle = "#fca5a5";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(obs.x, obs.y, obs.w, obs.h, 5);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawPlayer() {
    if (gameState !== "playing") return;

    const bob = Math.sin(pulseTime * 5) * 2.5;
    const px = player.x;
    const py = player.y - 18 + bob;

    ctx.save();

    // Action beam when placing a color
    if (player.beamTimer > 0) {
      player.beamTimer -= 0.016;
      const slotX = PEGS_START_X + selectedSlot * PEG_GAP;
      const slotY = ROW_START_Y + activeRow * ROW_HEIGHT + (ROW_HEIGHT - 6) / 2;
      ctx.strokeStyle = player.beamColor;
      ctx.lineWidth = 3;
      ctx.globalAlpha = Math.max(0, player.beamTimer / 0.18);
      ctx.beginPath();
      ctx.moveTo(px, py + 8);
      ctx.lineTo(slotX, slotY);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Thruster glow
    ctx.beginPath();
    ctx.arc(px, py + 10, 5 + Math.sin(pulseTime * 18) * 1.2, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(56, 189, 248, 0.45)";
    ctx.fill();

    // Drone body
    ctx.shadowColor = "rgba(56, 189, 248, 0.65)";
    ctx.shadowBlur = 10;
    ctx.fillStyle = "#0f172a";
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(px - 13, py - 9, 26, 18, 7);
    ctx.fill();
    ctx.stroke();

    // Visor eye
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#38bdf8";
    ctx.beginPath();
    ctx.roundRect(px - 7 + player.facing * 2, py - 3, 12, 5, 2.5);
    ctx.fill();

    ctx.restore();
  }

  function getPanelPositions() {
    const shift = currentLevel === 2 ? Math.sin(pulseTime * 1.4) * 55 : 0;
    return [
      { x: 6, y: 465 + shift, w: 16, h: 85, cx: 14, cy: 507 + shift },
      { x: WIDTH - 22, y: 465 - shift, w: 16, h: 85, cx: WIDTH - 14, cy: 507 - shift }
    ];
  }

  function getNearbyPanel() {
    if (gameState !== "playing") return null;
    const panels = getPanelPositions();
    for (let i = 0; i < panels.length; i++) {
      if (Math.hypot(player.x - panels[i].cx, player.y - panels[i].cy) <= 70) {
        return { x: panels[i].cx, y: panels[i].cy };
      }
    }
    return null;
  }

  function drawEnvironment() {
    ctx.save();

    // Back wall & floor perspective
    ctx.fillStyle = "#060b18";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Subtle wall paneling
    ctx.strokeStyle = "rgba(56, 189, 248, 0.08)";
    ctx.lineWidth = 1;
    for (let x = 26; x < WIDTH; x += 52) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, HEIGHT);
      ctx.stroke();
    }

    // Locked Vault Door (top center behind cipher bar)
    const doorColor = gameState === "won" ? "#22c55e" : gameState === "lost" ? "#ef4444" : "#38bdf8";
    ctx.fillStyle = "#0b1326";
    ctx.strokeStyle = doorColor;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(14, 10, WIDTH - 28, 72, 12);
    ctx.fill();
    ctx.stroke();

    // Left & Right Computer Terminals
    const terminals = [
      { x: 6, y: 120, w: 16, h: 120 },
      { x: WIDTH - 22, y: 120, w: 16, h: 120 },
      { x: 6, y: 310, w: 16, h: 120 },
      { x: WIDTH - 22, y: 310, w: 16, h: 120 }
    ];
    for (let i = 0; i < terminals.length; i++) {
      const t = terminals[i];
      ctx.fillStyle = "#0d162e";
      ctx.strokeStyle = "#1e3a5f";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(t.x, t.y, t.w, t.h, 4);
      ctx.fill();
      ctx.stroke();

      // Blinking server/computer LEDs
      for (let led = 0; led < 5; led++) {
        const active = Math.sin(pulseTime * 4 + i * 1.7 + led) > 0;
        ctx.fillStyle = active ? "#38bdf8" : "#1e293b";
        ctx.fillRect(t.x + 4, t.y + 12 + led * 20, t.w - 8, 6);
      }
    }

    // Digital Status Panels (shifting in Level 2)
    const panels = getPanelPositions();
    const nearbyPanel = getNearbyPanel();
    for (const p of panels) {
      const isNear = nearbyPanel && Math.abs(nearbyPanel.x - p.cx) < 5;
      ctx.fillStyle = "#091226";
      ctx.strokeStyle = isNear ? "#38bdf8" : currentLevel === 2 ? "rgba(245, 158, 11, 0.55)" : "rgba(139, 92, 246, 0.45)";
      ctx.lineWidth = isNear ? 2 : 1;
      ctx.beginPath();
      ctx.roundRect(p.x, p.y, p.w, p.h, 4);
      ctx.fill();
      ctx.stroke();

      // Animated waveform bar
      const barH = 18 + Math.sin(pulseTime * 6) * 12;
      ctx.fillStyle = isNear ? "#38bdf8" : currentLevel === 2 ? "rgba(245, 158, 11, 0.7)" : "rgba(139, 92, 246, 0.65)";
      ctx.fillRect(p.x + 4, p.y + p.h - 10 - barH, p.w - 8, barH);
    }

    if (nearbyPanel) {
      const promptX = nearbyPanel.x < WIDTH / 2 ? nearbyPanel.x + 26 : nearbyPanel.x - 86;
      ctx.fillStyle = "rgba(6, 11, 24, 0.9)";
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(promptX, nearbyPanel.y - 14, 62, 24, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#38bdf8";
      ctx.font = "bold 11px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("PRESS E", promptX + 31, nearbyPanel.y - 2);
    }

    ctx.restore();
  }

  let lastTime = 0;
  function render(ts) {
    const dt = lastTime ? Math.min(0.05, (ts - lastTime) / 1000) : 0.016;
    lastTime = ts;
    pulseTime = ts * 0.001;

    updatePlayer(dt);
    if (currentLevel === 2 && gameState === "playing") {
      level2TimeLeft -= dt;
      if (level2TimeLeft <= 0) {
        level2TimeLeft = 0;
        gameState = "lost";
        playTone(220, 0.18, "sawtooth", 0.07);
        setTimeout(() => playTone(165, 0.28, "sawtooth", 0.07), 160);
      }
      updateHUD();
    }
    ctx.clearRect(0, 0, WIDTH, HEIGHT);

    drawEnvironment();
    drawSecretBar();
    drawBoardRows();
    drawObstacles();
    drawPlayer();
    drawPaletteAndControls();
    drawParticles();
    drawUnlockBanner();
    drawLockBanner();

    requestAnimationFrame(render);
  }

  // Hit testing
  function getCanvasCoords(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * WIDTH,
      y: ((e.clientY - rect.top) / rect.height) * HEIGHT
    };
  }

  function hitTest(x, y) {
    // Palette
    const spacing = 68;
    const startX = WIDTH / 2 - ((COLORS.length - 1) * spacing) / 2;
    for (let i = 0; i < COLORS.length; i++) {
      const px = startX + i * spacing;
      if (Math.hypot(x - px, y - PALETTE_Y) <= 22) {
        return { type: "palette", index: i };
      }
    }

    // Active row slots
    if (gameState === "playing") {
      const rowY = ROW_START_Y + activeRow * ROW_HEIGHT + (ROW_HEIGHT - 6) / 2;
      for (let c = 0; c < CODE_LENGTH; c++) {
        const px = PEGS_START_X + c * PEG_GAP;
        if (Math.hypot(x - px, y - rowY) <= PEG_RADIUS + 4) {
          return { type: "slot", index: c };
        }
      }
    }

    // Clear button
    if (
      x >= CLEAR_BTN.x &&
      x <= CLEAR_BTN.x + CLEAR_BTN.w &&
      y >= CLEAR_BTN.y &&
      y <= CLEAR_BTN.y + CLEAR_BTN.h
    ) {
      return { type: "clear" };
    }

    // Submit button
    if (
      x >= SUBMIT_BTN.x &&
      x <= SUBMIT_BTN.x + SUBMIT_BTN.w &&
      y >= SUBMIT_BTN.y &&
      y <= SUBMIT_BTN.y + SUBMIT_BTN.h
    ) {
      return { type: "submit" };
    }

    return null;
  }

  canvas.addEventListener("mousemove", (e) => {
    const { x, y } = getCanvasCoords(e);
    hoverTarget = hitTest(x, y);
  });

  canvas.addEventListener("mouseleave", () => {
    hoverTarget = null;
  });

  canvas.addEventListener("click", (e) => {
    const { x, y } = getCanvasCoords(e);
    const target = hitTest(x, y);
    if (!target) return;

    if (target.type === "palette") {
      placeColor(target.index);
    } else if (target.type === "slot") {
      if (currentGuess[target.index] !== null) {
        clearSlot(target.index);
      } else {
        selectedSlot = target.index;
      }
    } else if (target.type === "clear") {
      clearRow();
    } else if (target.type === "submit") {
      submitGuess();
    }
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
      keys.left = true;
    } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
      keys.right = true;
    } else if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
      keys.up = true;
    } else if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") {
      keys.down = true;
    } else if (e.key === "e" || e.key === "E") {
      if (getNearbyPanel()) {
        openLogicPanel();
      }
    } else if (e.key >= "1" && e.key <= "6") {
      placeColor(Number(e.key) - 1);
    } else if (e.key === "Backspace") {
      e.preventDefault();
      clearSlot(selectedSlot);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (gameState !== "playing") {
        const nextLevel = gameState === "won" && currentLevel === 1 && logicNodesUnlocked >= requiredNodes ? 2 : 1;
        resetGame(nextLevel);
      } else {
        submitGuess();
      }
    }
  });

  window.addEventListener("keyup", (e) => {
    if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
      keys.left = false;
    } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
      keys.right = false;
    } else if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
      keys.up = false;
    } else if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") {
      keys.down = false;
    }
  });

  newGameBtn.addEventListener("click", () => {
    const nextLevel = gameState === "won" && currentLevel === 1 && logicNodesUnlocked >= requiredNodes ? 2 : 1;
    resetGame(nextLevel);
  });

  restartBtn.addEventListener("click", () => {
    logicModal.classList.add("hidden");
    resetGame(1);
  });

  soundToggle.addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    soundToggle.textContent = soundEnabled ? "SFX: ON" : "SFX: OFF";
  });

  // Interactive Logic Code Panels (Numbers, Symbols & Logical Patterns)
  const LOGIC_CHALLENGES = [
    {
      prompt: "GATE: 1010 XOR 1100 = ?",
      options: ["0110", "1110", "0010", "1000"],
      answer: "0110"
    },
    {
      prompt: "NUMBER PATTERN: 3, 6, 12, 24, ?",
      options: ["36", "48", "30", "42"],
      answer: "48"
    },
    {
      prompt: "NUMBER PATTERN: 2, 5, 10, 17, ?",
      options: ["24", "26", "25", "28"],
      answer: "26"
    },
    {
      prompt: "SYMBOL PATTERN: ▲, ■, ●, ▲, ■, ?",
      options: ["▲", "■", "●", "◆"],
      answer: "●"
    },
    {
      prompt: "SYMBOL CIPHER: ★=2, ◆=5 → ★ + ◆ + ★ = ?",
      options: ["7", "9", "10", "12"],
      answer: "9"
    },
    {
      prompt: "LOGIC GATE: (1 AND 0) OR 1 = ?",
      options: ["0", "1", "NULL", "2"],
      answer: "1"
    },
    {
      prompt: "HEX CODE: 0x0A + 0x05 = ?",
      options: ["15", "14", "16", "12"],
      answer: "15"
    },
    {
      prompt: "LOGIC PATTERN: A1, C3, E5, G7, ?",
      options: ["H8", "I9", "J10", "I8"],
      answer: "I9"
    }
  ];

  function openLogicPanel() {
    const challenge = LOGIC_CHALLENGES[Math.floor(Math.random() * LOGIC_CHALLENGES.length)];
    logicPrompt.textContent = challenge.prompt;
    logicFeedback.textContent = "";
    logicOptions.innerHTML = "";

    challenge.options.forEach((opt) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-ghost";
      btn.textContent = opt;
      btn.addEventListener("click", () => {
        if (opt === challenge.answer) {
          logicNodesUnlocked++;
          updateScore(150);
          const hintIndex = Math.floor(Math.random() * CODE_LENGTH);
          const hintColor = COLORS[secretCode[hintIndex]];
          if (gameState === "playing" && currentGuess[hintIndex] === null) {
            currentGuess[hintIndex] = secretCode[hintIndex];
            guesses[activeRow] = [...currentGuess];
          }
          logicFeedback.style.color = "#4ade80";
          logicFeedback.textContent = `SYSTEM NODE UNLOCKED! Slot ${hintIndex + 1} = ${hintColor.name} (${hintColor.label}).`;
          playTone(660, 0.14, "triangle", 0.08);
          setTimeout(() => logicModal.classList.add("hidden"), 1100);
        } else {
          logicFeedback.style.color = "#f87171";
          logicFeedback.textContent = "ACCESS DENIED. Try another value.";
          playTone(180, 0.12, "sawtooth", 0.06);
        }
      });
      logicOptions.appendChild(btn);
    });

    logicModal.classList.remove("hidden");
  }

  logicPanelBtn.addEventListener("click", openLogicPanel);
  closeLogicBtn.addEventListener("click", () => logicModal.classList.add("hidden"));

  setupHiDPI();
  resetGame();
  requestAnimationFrame(render);
})();
