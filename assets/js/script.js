const GAME_PRESETS = {
    4: { columns: 4, cards: 16, pairs: 8, time: 60 },
    6: { columns: 6, cards: 36, pairs: 18, time: 100 },
    8: { columns: 8, cards: 64, pairs: 32, time: 120 }
};

const LOCAL_RANKING_KEY = "memorice-local-ranking";
const PLAYER_ALIAS_KEY = "memorice-player-alias";
const AUDIO_MUTED_KEY = "memorice-audio-muted";

const winAudio = new Audio("./assets/audio/win.wav");
const loseAudio = new Audio("./assets/audio/lose.wav");
const clickAudio = new Audio("./assets/audio/click.wav");
const rightAudio = new Audio("./assets/audio/right.wav");
const wrongAudio = new Audio("./assets/audio/wrong.wav");

const modalElement = document.getElementById("config-modal");
const formElement = document.getElementById("config-form");
const aliasGroupElement = document.getElementById("alias-group");
const aliasInputElement = document.getElementById("player-alias");
const boardElement = document.getElementById("tablero");
const hitsElement = document.getElementById("aciertos");
const timeElement = document.getElementById("tiempo-restante");
const timeLabelElement = document.getElementById("tiempo-label");
const movesElement = document.getElementById("movimientos");
const profileElement = document.getElementById("perfil-partida");
const messageElement = document.getElementById("mensaje");
const restartButton = document.getElementById("reiniciar");
const audioToggleButton = document.getElementById("toggle-audio");
const subtitleElement = document.querySelector(".subtitle");
const rankingStatusElement = document.getElementById("ranking-status");
const rankingBodyElement = document.getElementById("ranking-body");
const recordModalElement = document.getElementById("record-modal");
const recordCopyElement = document.getElementById("record-copy");
const recordCloseButton = document.getElementById("record-close");
const audioElements = [winAudio, loseAudio, clickAudio, rightAudio, wrongAudio];

let deck = [];
let firstCard = null;
let secondCard = null;
let lockBoard = false;
let matches = 0;
let moves = 0;
let timer = 0;
let timerId = null;
let timerStarted = false;
let mismatchTimeoutId = null;
let gameOver = false;
let elapsedSeconds = 0;
let localRanking = loadRanking();
let currentAlias = loadAlias();
let isAudioMuted = loadAudioPreference();
let currentConfig = {
    boardSize: 8,
    mode: "timed",
    columns: 8,
    cards: 64,
    pairs: 32,
    initialTime: 120
};

function loadRanking() {
    try {
        const saved = localStorage.getItem(LOCAL_RANKING_KEY);
        const parsed = JSON.parse(saved ?? "[]");
        return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
        console.error(error);
        return [];
    }
}

function persistRanking() {
    localStorage.setItem(LOCAL_RANKING_KEY, JSON.stringify(localRanking));
}

function loadAlias() {
    return localStorage.getItem(PLAYER_ALIAS_KEY) ?? "";
}

function persistAlias(alias) {
    localStorage.setItem(PLAYER_ALIAS_KEY, alias);
}

function loadAudioPreference() {
    return localStorage.getItem(AUDIO_MUTED_KEY) === "true";
}

function persistAudioPreference() {
    localStorage.setItem(AUDIO_MUTED_KEY, String(isAudioMuted));
}

function shuffle(array) {
    for (let i = array.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [array[i], array[j]] = [array[j], array[i]];
    }

    return array;
}

function sanitizeAlias(value) {
    return value.replace(/\s+/g, " ").trim().slice(0, 18);
}

function escapeHtml(value) {
    return String(value)
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;")
        .replaceAll('"', "&quot;")
        .replaceAll("'", "&#39;");
}

function formatBoardSize(boardSize) {
    return `${boardSize}x${boardSize}`;
}

function formatElapsedTime(totalSeconds) {
    const safeSeconds = Math.max(0, Number(totalSeconds) || 0);
    const minutes = Math.floor(safeSeconds / 60);
    const seconds = safeSeconds % 60;
    return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function formatDelta(seconds) {
    const safeSeconds = Math.max(0, Number(seconds) || 0);
    return `${safeSeconds} s`;
}

function applyAudioState() {
    audioElements.forEach((audio) => {
        audio.muted = isAudioMuted;
    });

    audioToggleButton.textContent = isAudioMuted ? "Audio apagado" : "Audio encendido";
    audioToggleButton.setAttribute("aria-pressed", String(isAudioMuted));
    audioToggleButton.setAttribute(
        "aria-label",
        isAudioMuted ? "Activar sonido del juego" : "Desactivar sonido del juego"
    );
}

function playSound(audio) {
    if (isAudioMuted) {
        return;
    }

    audio.currentTime = 0;
    const playPromise = audio.play();

    if (playPromise instanceof Promise) {
        playPromise.catch(() => {});
    }
}

function toggleAudio() {
    isAudioMuted = !isAudioMuted;
    persistAudioPreference();
    applyAudioState();
    setMessage(
        isAudioMuted ? "Sonido silenciado. Puedes seguir jugando en modo silencioso." : "Sonido activado nuevamente.",
        "neutral"
    );
}

function getSelectedConfig() {
    const selectedBoard = formElement.querySelector('input[name="board-size"]:checked');
    const selectedMode = formElement.querySelector('input[name="game-mode"]:checked');

    if (!selectedBoard || !selectedMode) {
        return null;
    }

    const boardSize = Number(selectedBoard.value);
    const mode = selectedMode.value;
    const preset = GAME_PRESETS[boardSize];

    return {
        boardSize,
        mode,
        columns: preset.columns,
        cards: preset.cards,
        pairs: preset.pairs,
        initialTime: preset.time
    };
}

function updateAliasVisibility() {
    const selectedMode = formElement.querySelector('input[name="game-mode"]:checked');
    const isTimedMode = selectedMode?.value === "timed";
    aliasGroupElement.classList.toggle("is-hidden", !isTimedMode);
    aliasInputElement.required = isTimedMode;

    if (!isTimedMode) {
        aliasInputElement.value = "";
    } else if (!aliasInputElement.value && currentAlias) {
        aliasInputElement.value = currentAlias;
    }
}

function createDeck() {
    const numbers = [];

    for (let value = 1; value <= currentConfig.pairs; value += 1) {
        numbers.push(value, value);
    }

    return shuffle(numbers);
}

function sortRankingEntries(entries) {
    return [...entries].sort((left, right) => {
        if (left.boardSize !== right.boardSize) {
            return left.boardSize - right.boardSize;
        }

        if (left.timeSeconds !== right.timeSeconds) {
            return left.timeSeconds - right.timeSeconds;
        }

        return left.alias.localeCompare(right.alias, "es", { sensitivity: "base" });
    });
}

function renderRanking() {
    const sortedEntries = sortRankingEntries(localRanking);

    if (!sortedEntries.length) {
        rankingStatusElement.textContent = "Aún no hay tiempos guardados. Juega en contrarreloj para iniciar la tabla.";
        rankingBodyElement.innerHTML = `
            <tr>
                <td class="ranking-empty" colspan="4">Sin registros locales todavía.</td>
            </tr>
        `;
        return;
    }

    rankingStatusElement.textContent = `${sortedEntries.length} marca${sortedEntries.length === 1 ? "" : "s"} local${sortedEntries.length === 1 ? "" : "es"} guardada${sortedEntries.length === 1 ? "" : "s"}.`;
    rankingBodyElement.innerHTML = sortedEntries
        .map((entry, index) => {
            const medalMap = [
                { label: "Oro", className: "ranking-medal-gold", rowClass: "ranking-row-gold" },
                { label: "Plata", className: "ranking-medal-silver", rowClass: "ranking-row-silver" },
                { label: "Bronce", className: "ranking-medal-bronze", rowClass: "ranking-row-bronze" }
            ];
            const medal = medalMap[index];
            const positionMarkup = medal
                ? `<span class="ranking-medal ${medal.className}">${medal.label}</span>`
                : `<span class="ranking-medal">${index + 1}</span>`;
            const rowClass = medal ? `ranking-row-top ${medal.rowClass}` : "";

            return `
            <tr class="${rowClass}">
                <td>
                    <div class="ranking-player">
                        ${positionMarkup}
                        <span class="ranking-alias">${escapeHtml(entry.alias)}</span>
                    </div>
                </td>
                <td class="ranking-board">${formatBoardSize(entry.boardSize)}</td>
                <td class="ranking-time">${formatElapsedTime(entry.timeSeconds)}</td>
            </tr>
        `;
        })
        .join("");
}

function updateStats() {
    hitsElement.textContent = `${matches} / ${currentConfig.pairs}`;
    movesElement.textContent = `${moves}`;

    if (currentConfig.mode === "timed") {
        timeLabelElement.textContent = "Tiempo";
        timeElement.textContent = `${timer} s`;
        return;
    }

    timeLabelElement.textContent = "Modo";
    timeElement.textContent = "Libre";
}

function updateProfile() {
    const modeLabel = currentConfig.mode === "timed" ? "Contrarreloj" : "Libre";
    profileElement.textContent = `${currentConfig.boardSize} x ${currentConfig.boardSize} · ${modeLabel}`;
    subtitleElement.textContent = `Encuentra las ${currentConfig.pairs} parejas y limpia la matriz neón.`;
    boardElement.style.setProperty("--board-columns", currentConfig.columns);
    boardElement.dataset.density = currentConfig.boardSize >= 8
        ? "high"
        : currentConfig.boardSize >= 6
            ? "medium"
            : "low";
}

function setMessage(text, tone = "neutral") {
    messageElement.textContent = text;
    messageElement.dataset.tone = tone;
}

function openRecordModal(alias, improvementSeconds) {
    recordCopyElement.textContent = `Felicidades, ${alias}. Has mejorado tu marca por ${formatDelta(improvementSeconds)}.`;
    recordModalElement.classList.remove("is-hidden");
    document.body.classList.add("modal-open");
}

function closeRecordModal() {
    recordModalElement.classList.add("is-hidden");
    if (modalElement.classList.contains("is-hidden")) {
        document.body.classList.remove("modal-open");
    }
}

function saveTimedScore() {
    if (currentConfig.mode !== "timed" || !currentAlias) {
        return;
    }

    const existingEntry = localRanking.find((entry) =>
        entry.alias.toLowerCase() === currentAlias.toLowerCase() &&
        entry.boardSize === currentConfig.boardSize
    );

    if (!existingEntry) {
        localRanking.push({
            alias: currentAlias,
            boardSize: currentConfig.boardSize,
            timeSeconds: elapsedSeconds
        });
        persistRanking();
        renderRanking();
        return;
    }

    if (elapsedSeconds < existingEntry.timeSeconds) {
        const improvementSeconds = existingEntry.timeSeconds - elapsedSeconds;
        existingEntry.alias = currentAlias;
        existingEntry.timeSeconds = elapsedSeconds;
        persistRanking();
        renderRanking();
        openRecordModal(currentAlias, improvementSeconds);
    }
}

function revealCard(cardButton, value) {
    cardButton.classList.add("is-revealed");
    cardButton.disabled = true;
    cardButton.setAttribute("aria-label", `Carta revelada ${value}`);
}

function hideCard(cardButton) {
    cardButton.classList.remove("is-revealed");
    cardButton.disabled = false;
    cardButton.setAttribute(
        "aria-label",
        `Carta oculta ${Number(cardButton.dataset.index) + 1}`
    );
}

function markCardAsMatched(cardButton) {
    cardButton.classList.add("is-matched");
    cardButton.disabled = true;
    cardButton.setAttribute("aria-label", `Pareja confirmada ${cardButton.dataset.value}`);
}

function startTimer() {
    if (currentConfig.mode !== "timed" || timerStarted) {
        return;
    }

    timerStarted = true;
    timerId = window.setInterval(() => {
        timer -= 1;
        updateStats();

        if (timer <= 0) {
            timer = 0;
            updateStats();
            endGame(false);
        }
    }, 1000);
}

function stopTimer() {
    if (timerId) {
        window.clearInterval(timerId);
        timerId = null;
    }
}

function endGame(didWin) {
    stopTimer();
    lockBoard = true;
    gameOver = true;
    elapsedSeconds = currentConfig.mode === "timed"
        ? currentConfig.initialTime - timer
        : 0;

    const allCards = document.querySelectorAll(".card");
    allCards.forEach((card) => {
        card.disabled = true;
    });

    if (didWin) {
        const suffix = currentConfig.mode === "timed"
            ? ` en ${currentConfig.initialTime - timer} segundos`
            : " sin límite de tiempo";
        setMessage(`Red estabilizada${suffix}.`, "success");
        playSound(winAudio);
        saveTimedScore();
        return;
    }

    setMessage("Tiempo agotado. El sistema reveló toda la matriz.", "danger");
    playSound(loseAudio);

    allCards.forEach((card) => {
        if (!card.classList.contains("is-matched")) {
            const cardValue = Number(card.dataset.value);
            revealCard(card, cardValue);
        }
    });
}

function resetTurn() {
    firstCard = null;
    secondCard = null;
    lockBoard = false;
}

function handleMatch() {
    matches += 1;
    markCardAsMatched(firstCard);
    markCardAsMatched(secondCard);
    playSound(rightAudio);

    if (matches === currentConfig.pairs) {
        updateStats();
        endGame(true);
        return;
    }

    setMessage("Pareja validada. Sigue rastreando el patrón.", "success");
    updateStats();
    resetTurn();
}

function handleMismatch() {
    playSound(wrongAudio);
    lockBoard = true;
    setMessage("Señales distintas. Recalibrando panel...", "danger");

    mismatchTimeoutId = window.setTimeout(() => {
        if (gameOver) {
            return;
        }

        hideCard(firstCard);
        hideCard(secondCard);
        resetTurn();
        mismatchTimeoutId = null;
    }, 850);
}

function handleCardClick(cardButton) {
    if (lockBoard || gameOver || cardButton === firstCard) {
        return;
    }

    if (currentConfig.mode === "timed" && timer <= 0) {
        return;
    }

    startTimer();
    playSound(clickAudio);
    revealCard(cardButton, Number(cardButton.dataset.value));

    if (!firstCard) {
        firstCard = cardButton;
        setMessage("Primer nodo detectado. Busca su reflejo.", "neutral");
        return;
    }

    secondCard = cardButton;
    moves += 1;
    updateStats();

    if (firstCard.dataset.value === secondCard.dataset.value) {
        handleMatch();
        return;
    }

    handleMismatch();
}

function onBoardClick(event) {
    const cardButton = event.target.closest(".card");

    if (!cardButton || !boardElement.contains(cardButton)) {
        return;
    }

    handleCardClick(cardButton);
}

function createCard(value, index) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "card";
    button.dataset.value = value;
    button.dataset.index = index;
    button.setAttribute("role", "gridcell");
    button.setAttribute("aria-label", `Carta oculta ${index + 1}`);
    button.innerHTML = `
        <span class="card-media" aria-hidden="true">
            <img src="./assets/img/${value}.webp" alt="">
        </span>
        <span class="card-frame" aria-hidden="true">
            <span class="card-back-glow"></span>
        </span>
        <span class="card-door card-door-left" aria-hidden="true">
            <span class="card-door-panel"></span>
            <span class="card-door-label">SYS</span>
        </span>
        <span class="card-door card-door-right" aria-hidden="true">
            <span class="card-door-panel"></span>
            <span class="card-door-rail"></span>
        </span>
    `;

    return button;
}

function renderBoard() {
    const fragment = document.createDocumentFragment();

    deck.forEach((value, index) => {
        fragment.appendChild(createCard(value, index));
    });

    boardElement.replaceChildren(fragment);
}

function resetGame() {
    stopTimer();
    if (mismatchTimeoutId) {
        window.clearTimeout(mismatchTimeoutId);
        mismatchTimeoutId = null;
    }

    deck = createDeck();
    firstCard = null;
    secondCard = null;
    lockBoard = false;
    matches = 0;
    moves = 0;
    timer = currentConfig.initialTime;
    timerStarted = false;
    gameOver = false;
    elapsedSeconds = 0;

    updateProfile();
    updateStats();
    setMessage("Presiona una carta para iniciar la partida.", "neutral");
    renderBoard();
}

function startConfiguredGame() {
    const alias = sanitizeAlias(aliasInputElement.value);
    const selectedConfig = getSelectedConfig();

    if (!selectedConfig) {
        setMessage("Selecciona un tamaño de tablero y un modo antes de iniciar.", "danger");
        return;
    }

    const isTimedMode = selectedConfig.mode === "timed";

    if (isTimedMode && !alias) {
        aliasInputElement.focus();
        setMessage("Ingresa un alias para registrar tiempos en contrarreloj.", "danger");
        return;
    }

    currentAlias = isTimedMode ? alias : "";

    if (currentAlias) {
        aliasInputElement.value = currentAlias;
        persistAlias(currentAlias);
    }

    currentConfig = selectedConfig;
    modalElement.classList.add("is-hidden");
    document.body.classList.remove("modal-open");
    resetGame();
}

function reopenConfigModal() {
    stopTimer();
    modalElement.classList.remove("is-hidden");
    document.body.classList.add("modal-open");
    if (currentAlias) {
        aliasInputElement.value = currentAlias;
    }
    updateAliasVisibility();
    setMessage("Actualiza la configuración y vuelve a desplegar la matriz.", "neutral");
}

formElement.addEventListener("submit", (event) => {
    event.preventDefault();
    startConfiguredGame();
});

restartButton.addEventListener("click", reopenConfigModal);
audioToggleButton.addEventListener("click", toggleAudio);
recordCloseButton.addEventListener("click", closeRecordModal);
boardElement.addEventListener("click", onBoardClick);
formElement.elements["game-mode"].forEach((input) => {
    input.addEventListener("change", updateAliasVisibility);
});

document.body.classList.add("modal-open");
aliasInputElement.value = currentAlias;
updateAliasVisibility();
applyAudioState();
updateProfile();
updateStats();
renderRanking();
setMessage("Configura la partida para iniciar el sistema.", "neutral");
