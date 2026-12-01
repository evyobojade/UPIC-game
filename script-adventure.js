(() => {
      "use strict";
      const progressStorageKey = "u-pic-unlocked-levels-clockwise-v1"; // levels renumbered clockwise after alpha playtest
      const progressInitKey = "u-pic-level-progression-v3";
      const legacyStorageKey = "u-pic-mcpherson-unlocked";
      const audioStorageKey = "u-pic-audio-settings";
      const tutorialStorageKey = "u-pic-first-play-guide-seen-v2";
      const hintStorageKey = "u-pic-hint-count-v1";
      const exploredStorageKey = "u-pic-exploration-rewards-v1";
      const treasureStorageKey = "u-pic-hidden-treasures-v1";
      const dailyQuestStorageKey = "u-pic-daily-quests-v1";
      const triviaStorageKey = "u-pic-trivia-answered-v1";
      let unlockedLevels = new Set();
      let exploredRewardBuildings = new Set();
      let foundTreasures = new Set();
      let dailyQuestState = { date: "", visited: [], treasureFound: false, triviaAnswered: false, rewardClaimed: false };
      let triviaBuildingId = null;
      let levelSolved = false;
      let tutorialSeen = false;
      let audioPreferences = { effects: true, music: false };
      try {
        tutorialSeen = localStorage.getItem(tutorialStorageKey) === "true";
      } catch (error) {
        console.warn("U-pic could not read the tutorial setting; this session will still work.", error);
      }
      try {
        const savedAudio = JSON.parse(localStorage.getItem(audioStorageKey) || "null");
        if (savedAudio && typeof savedAudio.effects === "boolean" && typeof savedAudio.music === "boolean") {
          audioPreferences = savedAudio;
        }
      } catch (error) {
        console.warn("U-pic could not read saved audio preferences; default audio settings will be used.", error);
      }

      let audioContext = null;
      let musicOscillators = [];
      let musicGain = null;

      let hints = 3;
      let activeBuilding = null;
      let userLetters = [];
      let hintedLetters = [];
      let keyboardSelections = [];
      let keyboardTiles = [];
      let displayedClues = [];
      let displayedClueSet = 0; // 0 = photos 1–4, 1 = photos 5–8
      let selectedMapBuilding = null;
      let travelTimer = 0;
      let travelSequence = 0;
      const shuffled = items => {
        const result = [...items];
        for (let index = result.length - 1; index > 0; index -= 1) {
          const swapIndex = Math.floor(Math.random() * (index + 1));
          [result[index], result[swapIndex]] = [result[swapIndex], result[index]];
        }
        return result;
      };

      const pages = [...document.querySelectorAll(".page")];
      const grid = document.getElementById("clue-grid");
      const slots = document.getElementById("letter-slots");
      const keyboard = document.getElementById("fake-keyboard");
      const status = document.getElementById("status-message");
      const hintButton = document.getElementById("hint-button");
      const hintCount = document.getElementById("hint-count");
      const buildingModal = document.getElementById("building-modal");
      const winModal = document.getElementById("win-modal");
      const settingsModal = document.getElementById("settings-modal");
      const tourBackdrop = document.getElementById("tour-backdrop");
      const tourCard = document.getElementById("tour-card");
      const tourSteps = [
        { selector: "#clue-grid", icon: "👀", title: "Study the pictures", copy: "Look closely at all four clues. They share one word or idea." },
        { selector: "#letter-slots", icon: "🧩", title: "Build your answer", copy: "Your letters fill these slots. Tap a filled slot to remove that letter." },
        { selector: "#fake-keyboard", icon: "⌨️", title: "Choose letter tiles", copy: "Tap the randomized letters to spell your answer. The game checks it automatically." },
        { selector: "#hint-button", icon: "💡", title: "Need a hint?", copy: "Use one of your three hints to reveal a letter. Solve the level to refill them." },
        { selector: "#swap-button", icon: "🔄", title: "Swap the pictures", copy: "Switch between the first four and the other four real-photo clues. The answer stays the same." },
        { selector: ".back-button", icon: "🗺️", title: "Return to the map", copy: "Use this button to leave the puzzle and go back to campus." },
        { selector: "#game-help-button", icon: "❔", title: "Replay this guide", copy: "You can open this walkthrough again any time with the question-mark button." }
      ];
      let tourStepIndex = 0;
      const mapNodes = document.getElementById("map-nodes");
      const menuToggle = document.getElementById("menu-toggle");
      const menuPanel = document.getElementById("menu-panel");
      const effectsToggle = document.getElementById("effects-toggle");
      const musicToggle = document.getElementById("music-toggle");
      const audioStatus = document.getElementById("audio-status");

      // Real stock photographs from Pexels. The Pexels License permits free use;
      // attribution is not required, but photo-page links are listed in README.md.
      const clue = (photoIds, captions) => photoIds.map((photoId, index) => ({
        image: `https://images.pexels.com/photos/${photoId}/pexels-photo-${photoId}.jpeg?auto=compress&cs=tinysrgb&w=900`,
        caption: captions[index]
      }));
      const illustratedClues = (topic, captions) => captions.map((caption, index) => ({
        image: `assets/clues/${topic}-${index + 1}.svg`,
        caption
      }));
      const realBuildingPhoto = (image, caption, credit, source) => ({ image, caption, credit, source });
      const buildings = [
        {
          level: 1, id: "mcpherson", name: "McPherson Library", icon: "📚", left: 68, top: 41, width: 21, height: 16, labelTop: 63,
          answer: "reading",
          answers: ["reading", "books", "library", "pages"],
          answerClues: { library: [0, 2, 4, 6], pages: [1, 3, 5, 7] },
          clues: clue([11954964, 9158359, 40249095, 3832026, 6550123, 320265, 10803232, 267582], ["Reading in a library", "Reading a book", "A quiet library", "Marking a page with a bookmark", "Reading beside bookshelves", "A book with a red bookmark", "Reading in a vintage library", "Glasses resting on an open book"]),
          description: "The McPherson Library is UVic's main library and an important place for study and research. Students can use library collections, research support, study spaces, and resources for their coursework.",
          facts: ["Books, journals, and digital resources", "Individual and group study", "Research help and learning support"],
          photo: realBuildingPhoto("https://commons.wikimedia.org/wiki/Special:FilePath/UVic_McPherson_Library.jpg?width=900", "Exterior of McPherson Library", "Photo: Thedarkempire · CC BY-SA 4.0", "https://commons.wikimedia.org/wiki/File:UVic_McPherson_Library.jpg")
        },
        {
          level: 5, id: "cornett", name: "Cornett Building", icon: "🧠", left: 10, top: 38, width: 24, height: 16, labelTop: 62,
          answer: "mind",
          answers: ["mind", "brain", "think", "ideas"],
          answerClues: { brain: [0, 4], think: [1, 3, 5], ideas: [2, 6] },
          clues: illustratedClues("mind", ["A brain and its thoughts", "A thinking face", "A bright idea", "Solving a problem", "The human brain", "A reflective expression", "An idea taking shape", "A problem-solving grid"]),
          description: "The Cornett Building houses academic spaces used by departments in the humanities and social sciences. It is a place where students explore people, behaviour, communication, and ideas.",
          facts: ["Academic departments and classrooms", "Learning about people and ideas", "Teaching and student study"],
          photo: realBuildingPhoto("https://www.uvic.ca/info/_assets/images/content-main/buildings-cornett-720x405.jpg", "Exterior of the Cornett Building", "Photo: University of Victoria", "https://www.uvic.ca/search/buildings/pages/cornett.php")
        },
        {
          level: 6, id: "strong", name: "David Strong Building", icon: "📘", left: 18, top: 22, width: 21, height: 17, labelTop: 61,
          answer: "study",
          answers: ["study", "notes", "learn", "homework"],
          answerClues: { notes: [3, 4, 5, 7], homework: [3, 5, 7] },
          clues: clue([8199762, 9572464, 5234735, 6549368, 3832033, 8553917, 8423404, 6958536], ["Students studying", "Library study", "Study partners", "Study materials", "Sticky notes marking pages", "Highlighting notes", "Classroom discussion", "Highlighting a textbook"]),
          description: "The David Strong Building is an academic building on UVic's campus. Students use campus learning spaces to attend classes, work on assignments, and meet with classmates.",
          facts: ["Academic and teaching spaces", "Student learning", "A place to work on coursework"],
          photo: realBuildingPhoto("https://www.uvic.ca/info/_assets/images/content-main/buildings-dsb-720x405.jpg", "Exterior of the David Strong Building", "Photo: University of Victoria", "https://www.uvic.ca/search/buildings/pages/david-strong.php")
        },
        {
          level: 4, id: "maclaurin", name: "MacLaurin Building", icon: "✏️", left: 11, top: 56, width: 22, height: 15, labelTop: 59,
          answer: "teach",
          answers: ["teach", "lesson", "school", "classroom"],
          clues: clue([8923154, 5212342, 5212337, 301943, 8923076, 256520, 8923042, 265076], ["Teacher in class", "Teaching students", "Classroom lesson", "A desk with a red apple", "Teacher helping students", "An apple on a stack of books", "Teacher guiding a lesson", "ABC on a chalkboard"]),
          description: "The MacLaurin Building is closely associated with education and learning at UVic. It includes spaces used for teaching, studying, and preparing for work in educational settings.",
          facts: ["Education-related learning", "Teaching and study spaces", "A place for students and instructors"],
          photo: realBuildingPhoto("https://www.uvic.ca/info/_assets/images/content-main/buildings-maclaurin-720x405.jpg", "Exterior of the MacLaurin Building", "Photo: University of Victoria", "https://www.uvic.ca/search/buildings/pages/maclaurin.php")
        },
        {
          level: 3, id: "ecss", name: "Engineering & Computer Science", icon: "💻", left: 37, top: 68, width: 23, height: 18, labelTop: 57,
          answer: "coding",
          answers: ["coding", "program", "computer", "software"],
          clues: clue([7988086, 12899157, 9553905, 920631, 6424590, 34803966, 102061, 7915211], ["Writing computer code", "Code on a screen", "Programmer at work", "Backlit keyboard keys", "Code on a laptop", "Debugging code", "Programming workspace", "A glowing keyboard"]),
          description: "The Engineering and Computer Science building supports learning and research in computing and engineering. Students use its academic spaces to work on programming, systems, design, and engineering projects.",
          facts: ["Computer science and engineering", "Computing labs and academic spaces", "Programming, design, and projects"],
          photo: realBuildingPhoto("https://commons.wikimedia.org/wiki/Special:FilePath/UVic_ECS_Building.png?width=900", "Exterior of the Engineering & Computer Science building", "Photo: Thedarkempire · CC BY-SA 4.0", "https://commons.wikimedia.org/wiki/File:UVic_ECS_Building.png")
        },
        {
          level: 2, id: "bob", name: "Bob Wright Centre", icon: "🔬", left: 62, top: 65, width: 28, height: 19, labelTop: 65,
          answer: "science",
          answers: ["science", "research", "experiment", "laboratory"],
          answerClues: { experiment: [2, 4, 6], laboratory: [0, 2, 6] },
          clues: clue([6129892, 15831835, 3735786, 8442282, 9243743, 8495471, 9243745, 34195083], ["Laboratory microscope", "Scientist at work", "Chemistry experiment", "Scientific research", "Scientists experimenting", "Stargazing with a telescope", "Laboratory research", "A telescope under the stars"]),
          description: "The Bob Wright Centre is part of UVic's science and research environment. It supports learning and research in areas such as physics and astronomy, with spaces used by students, instructors, and researchers.",
          facts: ["Science and research spaces", "Learning and collaboration", "Connected with UVic's science community"],
          photo: realBuildingPhoto("https://www.uvic.ca/info/_assets/images/content-main/buildings-bwc-720x405.jpg", "Exterior of the Bob Wright Centre", "Photo: University of Victoria", "https://www.uvic.ca/search/buildings/pages/bob-wright-centre-ocean-earth-and-atmospheric-sciences.php")
        },
        {
          level: 7, id: "jcc", name: "Jamie Cassels Centre", icon: "🎤", left: 40, top: 13, width: 18, height: 16, labelTop: 67,
          answer: "events",
          answers: ["events", "party", "concert", "celebrate"],
          answerClues: { concert: [0, 1, 4], party: [3, 5, 6, 7], celebrate: [3, 5, 6, 7] },
          clues: clue([37805464, 7431367, 19234633, 35120738, 9001997, 8065844, 8516711, 796606], ["Live performance", "Singer with microphone", "Event crowd", "People celebrating", "Stage ready for a performance", "Confetti over a cheering crowd", "Scattered confetti", "Balloons and confetti"]),
          description: "The Jamie Cassels Centre is a central campus venue used for a range of university activities and gatherings. Its event spaces help bring students, faculty, and visitors together.",
          facts: ["Meetings and gatherings", "University events", "A recognizable campus landmark"],
          photo: realBuildingPhoto("https://www.uvic.ca/info/_assets/images/content-main/buildings-jamie-cassels-720x405.jpg", "Exterior of the Jamie Cassels Centre", "Photo: University of Victoria", "https://www.uvic.ca/search/buildings/pages/jamie-cassels-centre.php")
        },
        {
          level: 8, id: "cle", name: "Clearihue Building", icon: "🌎", left: 58, top: 20, width: 18, height: 18, labelTop: 68,
          answer: "language",
          answers: ["language", "words", "speech", "alphabet"],
          answerClues: { words: [0, 2, 6], speech: [0, 4], alphabet: [3, 7] },
          clues: illustratedClues("language", ["Letters and speech", "Languages around the world", "A dictionary", "Letters and alphabets", "A conversation", "A world of languages", "Word definitions", "Writing systems"]),
          description: "Clearihue is associated with humanities teaching at UVic, including language-related learning. Its classrooms and academic spaces support students studying languages, literature, and other humanities subjects.",
          facts: ["Humanities and language learning", "Classrooms and academic spaces", "Study across cultures and ideas"],
          photo: realBuildingPhoto("https://commons.wikimedia.org/wiki/Special:FilePath/UVic_Clearihue_Building.jpg?width=900", "Exterior of the Clearihue Building", "Photo: Thedarkempire · CC BY-SA 4.0", "https://commons.wikimedia.org/wiki/File:UVic_Clearihue_Building.jpg")
        }
      ];

      buildings.sort((a, b) => a.level - b.level);

      // Debrief questions (v2). Each answer is taught on the mission card before the puzzle, and the
      // wrong options are real roles of OTHER buildings, so even a wrong guess teaches something.
      // Facts checked against uvic.ca building pages (Nov 2026).
      const campusTrivia = {
        mcpherson: { question: "Where in McPherson would you go for writing and math help?", choices: ["The Learning Commons on the main floor", "The observatory on the top floor", "The Farquhar Auditorium"], answer: 0, fact: "The Learning Commons on McPherson's main floor has writing, math & stats and research help. (The observatory is on the Bob Wright Centre, and the Farquhar Auditorium is in the Jamie Cassels Centre.)" },
        cornett: { question: "Which department would you find in the Cornett Building?", choices: ["Psychology", "Computer Science", "Music"], answer: 0, fact: "Cornett is home to Psychology, Sociology and Anthropology. Computer Science lives in ECS, and Music is in MacLaurin." },
        strong: { question: "What was the David Strong Building called when it opened in 1996?", choices: ["The Classroom Building", "The University Centre", "The Science Building"], answer: 0, fact: "It was simply the Classroom Building until it was renamed in 2000. (The University Centre is today's Jamie Cassels Centre.)" },
        maclaurin: { question: "Besides Education, which school is in the MacLaurin Building?", choices: ["The School of Music", "The School of Earth and Ocean Sciences", "The Faculty of Humanities"], answer: 0, fact: "MacLaurin holds the Faculty of Education and the School of Music. Earth and Ocean Sciences is in the Bob Wright Centre, and Humanities is in Clearihue." },
        ecss: { question: "What does ECS stand for?", choices: ["Engineering and Computer Science", "Environmental and Climate Studies", "Education and Community Services"], answer: 0, fact: "ECS is the Engineering and Computer Science building, where programming labs happen." },
        bob: { question: "What can anyone visit on the 5th floor of the Bob Wright Centre on Wednesday evenings?", choices: ["A free telescope open house", "A student concert", "Drop-in writing tutoring"], answer: 0, fact: "UVic's observatory runs free Wednesday open houses with one of the largest telescopes on a Canadian campus. Writing help is at McPherson's Learning Commons." },
        jcc: { question: "Which of these is inside the Jamie Cassels Centre?", choices: ["The 1,200-seat Farquhar Auditorium", "UVic's big rooftop telescope", "The Learning Commons"], answer: 0, fact: "The Jamie Cassels Centre (the University Centre until 2020) holds the Farquhar Auditorium, Mystic Market and the Welcome Centre. The telescope is on the Bob Wright Centre, and the Learning Commons is in McPherson." },
        cle: { question: "Your laptop crashed. What can you find in Clearihue?", choices: ["The Computer Help Desk", "The Farquhar Auditorium", "The School of Music"], answer: 0, fact: "Clearihue has the Computer Help Desk, student computer labs and the Faculty of Humanities. It's also UVic's oldest academic building (1962)." }
      };

      function todayKey() {
        const now = new Date();
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
      }

      function loadEngagementState() {
        try {
          foundTreasures = new Set(JSON.parse(localStorage.getItem(treasureStorageKey) || "[]").filter(id => buildings.some(b => b.id === id)));
          const savedDaily = JSON.parse(localStorage.getItem(dailyQuestStorageKey) || "null");
          if (savedDaily && savedDaily.date === todayKey()) {
            dailyQuestState = {
              date: savedDaily.date,
              visited: Array.isArray(savedDaily.visited) ? savedDaily.visited.filter(id => buildings.some(b => b.id === id)) : [],
              treasureFound: Boolean(savedDaily.treasureFound),
              triviaAnswered: Boolean(savedDaily.triviaAnswered),
              rewardClaimed: Boolean(savedDaily.rewardClaimed)
            };
          } else {
            dailyQuestState = { date: todayKey(), visited: [], treasureFound: false, triviaAnswered: false, rewardClaimed: false };
            saveEngagementState();
          }
        } catch (error) {
          console.warn("U-pic could not load exploration extras; they will restart for this session.", error);
        }
      }

      function saveEngagementState() {
        try {
          dailyQuestState.date = todayKey();
          localStorage.setItem(treasureStorageKey, JSON.stringify([...foundTreasures]));
          localStorage.setItem(dailyQuestStorageKey, JSON.stringify(dailyQuestState));
        } catch (error) {
          console.warn("U-pic could not save exploration extras.", error);
        }
      }

      function updateDailyQuestProgress() {
        if (dailyQuestState.date !== todayKey()) {
          dailyQuestState = { date: todayKey(), visited: [], treasureFound: false, triviaAnswered: false, rewardClaimed: false };
        }
        const tasks = [
          { done: dailyQuestState.visited.length >= 2, text: `Visit 2 different buildings (${Math.min(2, dailyQuestState.visited.length)}/2)` },
          { done: dailyQuestState.treasureFound, text: "Find a hidden campus treasure" },
          { done: dailyQuestState.triviaAnswered, text: "Answer one campus trivia question" }
        ];
        const completed = tasks.filter(task => task.done).length;
        document.getElementById("daily-quest-progress").textContent = `${completed}/3`;

        document.getElementById("treasure-count").textContent = `${foundTreasures.size}/8`;
        saveEngagementState();
      }

      function recordDailyVisit(building) {
        if (!dailyQuestState.visited.includes(building.id)) dailyQuestState.visited.push(building.id);
        updateDailyQuestProgress();
      }

      const treasureWords = {
        mcpherson: "books", cornett: "ideas", strong: "learn", maclaurin: "class",
        ecss: "code", bob: "lab", jcc: "stage", cle: "words"
      };
      const treasurePictureClues = {
        mcpherson: [{icon:"📚",label:"Bookshelf"},{icon:"📖",label:"Open book"},{icon:"📰",label:"Reading"},{icon:"🔖",label:"Bookmark"}],
        cornett: [{icon:"💡",label:"Bright idea"},{icon:"🧠",label:"Thinking"},{icon:"💭",label:"Thought"},{icon:"📝",label:"Brainstorm"}],
        strong: [{icon:"🎓",label:"Graduation"},{icon:"✏️",label:"Learning"},{icon:"🏫",label:"Classroom"},{icon:"📘",label:"Study"}],
        maclaurin: [{icon:"👩‍🏫",label:"Teacher"},{icon:"🧑‍🎓",label:"Student"},{icon:"🧑‍🏫",label:"Class"},{icon:"📋",label:"Lesson"}],
        ecss: [{icon:"💻",label:"Computer"},{icon:"⌨️",label:"Keyboard"},{icon:"🧩",label:"Code"},{icon:"🖥️",label:"Monitor"}],
        bob: [{icon:"🧪",label:"Experiment"},{icon:"🔬",label:"Microscope"},{icon:"⚗️",label:"Lab glassware"},{icon:"⚛️",label:"Science"}],
        jcc: [{icon:"🎭",label:"Theatre"},{icon:"🎤",label:"Microphone"},{icon:"🎬",label:"Performance"},{icon:"🎟️",label:"Show"}],
        cle: [{icon:"🔤",label:"Alphabet"},{icon:"💬",label:"Speech"},{icon:"📕",label:"Dictionary"},{icon:"✉️",label:"Written words"}]
      };
      let treasureAnswer = "";
      let treasureEntry = "";
      let treasureKeyLetters = [];

      function openActivityModal(title, eyebrow, content) {
        document.getElementById("activity-modal-title").textContent = title;
        document.getElementById("activity-modal-eyebrow").textContent = eyebrow;
        const target = document.getElementById("activity-modal-content");
        target.replaceChildren();
        target.append(content);
        const modal = document.getElementById("activity-modal");
        modal.classList.add("open");
        modal.setAttribute("aria-hidden", "false");
        document.body.classList.add("modal-open");
      }

      function closeActivityModal() {
        const modal = document.getElementById("activity-modal");
        modal.classList.remove("open");
        modal.setAttribute("aria-hidden", "true");
        document.body.classList.remove("modal-open");
      }

      function activityText(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        node.textContent = text;
        return node;
      }

      function openDailyQuests() {
        const content = document.createElement("div");
        content.className = "activity-modal-section";
        const intro = activityText("p", "activity-intro", "Your daily checklist has three steps. First, select and visit two different buildings on the map. At a selected building, open Treasures and solve its bonus word. Then solve that building's main level to unlock its information and answer its Campus trivia question. Finish all three tasks to claim +1 hint. Your progress resets each day.");
        const list = document.createElement("ul");
        list.className = "daily-quest-list modal-quest-list";
        const tasks = [
          { done: dailyQuestState.visited.length >= 2, text: `Visit 2 different buildings (${Math.min(2, dailyQuestState.visited.length)}/2)` },
          { done: dailyQuestState.treasureFound, text: "Solve a hidden treasure puzzle" },
          { done: dailyQuestState.triviaAnswered, text: "Answer one campus trivia question correctly" }
        ];
        tasks.forEach(task => {
          const li = activityText("li", task.done ? "quest-done" : "", `${task.done ? "✓" : "○"} ${task.text}`);
          list.append(li);
        });
        const progress = activityText("strong", "activity-progress modal-progress", `${tasks.filter(task => task.done).length}/3 completed`);
        const feedback = activityText("p", "activity-feedback", dailyQuestState.rewardClaimed ? "Today's hint reward has already been claimed." : "Your daily progress is saved in this browser.");
        feedback.id = "daily-quest-feedback";
        const claim = activityText("button", "button gold modal-action", dailyQuestState.rewardClaimed ? "Daily reward claimed" : "Claim daily reward (+1 hint)");
        claim.type = "button";
        claim.disabled = tasks.some(task => !task.done) || dailyQuestState.rewardClaimed;
        claim.addEventListener("click", claimDailyQuestReward);
        const howTo = activityText("div", "activity-howto", "Where to find each task: choose building markers on the campus map → use the building panel to open its treasure puzzle or trivia. Trivia unlocks after that building's main level is solved.");
        content.append(intro, howTo, list, progress, feedback, claim);
        openActivityModal("Daily exploration quests", "Refreshes every day", content);
      }

      function openTreasurePuzzle() {
        if (!selectedMapBuilding) return;
        const building = selectedMapBuilding;
        if (foundTreasures.has(building.id)) {
          const content = activityText("p", "activity-intro", `You already found the ${building.name} treasure. Each building has one unique treasure puzzle.`);
          openActivityModal("Treasure collected!", "Hidden treasure", content);
          return;
        }
        treasureAnswer = treasureWords[building.id] || "campus";
        treasureEntry = "";
        const content = document.createElement("div");
        content.className = "treasure-game";
        content.append(activityText("p", "activity-intro", `A bonus puzzle for ${building.name}: all four illustrations point to one related word. Use the letter tiles to solve it. You earn +1 hint once per building (maximum 3 hints).`));
        const pictureGrid = document.createElement("div");
        pictureGrid.className = "treasure-picture-grid";
        (treasurePictureClues[building.id] || []).forEach(clueItem => {
          const figure = document.createElement("figure");
          figure.className = "treasure-clue-card treasure-illustration-card";
          const illustration = activityText("span", "treasure-clue-illustration", clueItem.icon);
          illustration.setAttribute("aria-hidden", "true");
          const caption = activityText("figcaption", "treasure-clue-caption", clueItem.label);
          figure.append(illustration, caption);
          pictureGrid.append(figure);
        });
        content.append(pictureGrid);
        const slots = document.createElement("div");
        slots.className = "treasure-slots";
        slots.id = "treasure-slots";
        for (let i = 0; i < treasureAnswer.length; i += 1) {
          const slot = activityText("span", "treasure-slot", "");
          slots.append(slot);
        }
        content.append(slots);
        const pool = shuffled([...treasureAnswer.toUpperCase().split(""), ..."RTAEOMN".split("")].slice(0, treasureAnswer.length + 5));
        treasureKeyLetters = pool;
        const keyboard = document.createElement("div");
        keyboard.className = "treasure-keyboard";
        keyboard.id = "treasure-keyboard";
        pool.forEach((letter, index) => {
          const key = activityText("button", "treasure-key", letter);
          key.type = "button";
          key.addEventListener("click", () => {
            if (treasureEntry.length >= treasureAnswer.length) return;
            treasureEntry += letter.toLowerCase();
            renderTreasureSlots();
            key.disabled = true;
            key.dataset.used = "true";
          });
          keyboard.append(key);
        });
        content.append(keyboard);
        const feedback = activityText("p", "activity-feedback", "Tap letters to fill the answer. Tap a filled slot to remove it.");
        feedback.id = "treasure-feedback";
        const controls = document.createElement("div");
        controls.className = "treasure-controls";
        const clear = activityText("button", "button secondary", "Clear letters");
        clear.type = "button";
        clear.addEventListener("click", () => {
          treasureEntry = "";
          keyboard.querySelectorAll("button").forEach(key => { key.disabled = false; delete key.dataset.used; });
          renderTreasureSlots();
        });
        const check = activityText("button", "button gold", "Check answer");
        check.type = "button";
        check.addEventListener("click", () => {
          const status = document.getElementById("treasure-feedback");
          if (treasureEntry !== treasureAnswer) {
            status.textContent = "Not quite! Try another combination.";
            status.className = "activity-feedback wrong";
            return;
          }
          if (hints >= 3) {
            status.textContent = "Correct! Your hint pouch is full. Spend a hint, then solve this treasure again to collect its reward.";
            status.className = "activity-feedback";
            return;
          }
          foundTreasures.add(building.id);
          dailyQuestState.treasureFound = true;
          hints += 1;
          saveHintState();
          updateDailyQuestProgress();
          renderPuzzle();
          renderMap();
          status.textContent = `Correct! You uncovered the ${building.name} treasure and earned +1 hint. You now have ${hints}/3 hints.`;
          status.className = "activity-feedback correct";
          check.disabled = true;
          keyboard.querySelectorAll("button").forEach(key => key.disabled = true);
          document.getElementById("treasure-search-button").textContent = "✓ Treasure collected";
          document.getElementById("treasure-search-button").disabled = true;
        });
        controls.append(clear, check);
        content.append(controls, feedback);
        openActivityModal(`Hidden treasure: ${building.name}`, "4 pictures · 1 word", content);
        renderTreasureSlots();
      }

      function renderTreasureSlots() {
        const target = document.getElementById("treasure-slots");
        if (!target) return;
        target.replaceChildren();
        for (let index = 0; index < treasureAnswer.length; index += 1) {
          const slot = activityText("button", `treasure-slot${treasureEntry[index] ? " filled" : ""}`, treasureEntry[index] ? treasureEntry[index].toUpperCase() : "");
          slot.type = "button";
          slot.setAttribute("aria-label", treasureEntry[index] ? `Remove letter ${treasureEntry[index]}` : "Empty answer slot");
          slot.addEventListener("click", () => {
            if (!treasureEntry[index]) return;
            treasureEntry = treasureEntry.slice(0, index) + treasureEntry.slice(index + 1);
            const keys = document.querySelectorAll("#treasure-keyboard button");
            const letter = slot.textContent;
            const key = [...keys].find(item => item.disabled && item.textContent === letter);
            if (key) { key.disabled = false; delete key.dataset.used; }
            renderTreasureSlots();
          });
          target.append(slot);
        }
      }

      function searchForTreasure() {
        if (!selectedMapBuilding) return;
        openTreasurePuzzle();
      }

      function openTrivia() {
        if (!selectedMapBuilding) return;
        const building = selectedMapBuilding;
        if (!unlockedLevels.has(building.level)) {
          const lockedMessage = activityText("p", "activity-intro", `Campus trivia for ${building.name} is locked. Solve the main picture puzzle for Level ${building.level} first to unlock this building's information and trivia.`);
          openActivityModal("Campus trivia locked", "Solve the main puzzle first", lockedMessage);
          return;
        }
        const trivia = campusTrivia[building.id];
        const content = document.createElement("div");
        content.className = "trivia-modal-content";
        content.append(activityText("p", "activity-intro", `Choose the best answer for ${building.name}. Answer correctly to complete the trivia part of today's quest. ${trivia.question}`));
        const choices = document.createElement("div");
        choices.className = "trivia-choices";
        const feedback = activityText("p", "trivia-feedback", "");
        trivia.choices.forEach((choice, index) => {
          const button = activityText("button", "trivia-choice", choice);
          button.type = "button";
          button.addEventListener("click", () => {
            if (index === trivia.answer) {
              feedback.textContent = `Correct! ${trivia.fact}`;
              feedback.className = "trivia-feedback correct";
              dailyQuestState.triviaAnswered = true;
              updateDailyQuestProgress();
              choices.querySelectorAll("button").forEach(option => option.disabled = true);
            } else {
              feedback.textContent = "Not quite — try again!";
              feedback.className = "trivia-feedback try-again";
            }
          });
          choices.append(button);
        });
        content.append(choices, feedback);
        openActivityModal("Campus trivia", "Learn something about UVic", content);
      }

      function claimDailyQuestReward() {
        if (dailyQuestState.visited.length < 2 || !dailyQuestState.treasureFound || !dailyQuestState.triviaAnswered || dailyQuestState.rewardClaimed) return;
        if (hints >= 3) {
          const feedback = document.getElementById("daily-quest-feedback");
          if (feedback) feedback.textContent = "Your hint pouch is full. Spend a hint, then claim this reward before the day ends.";
          return;
        }
        hints += 1;
        dailyQuestState.rewardClaimed = true;
        saveHintState();
        renderPuzzle();
        updateDailyQuestProgress();
        const feedback = document.getElementById("daily-quest-feedback");
        if (feedback) feedback.textContent = `Daily reward claimed! You now have ${hints}/3 hints.`;
        openDailyQuests();
      }

      function saveProgress() {
        try {
          localStorage.setItem(progressStorageKey, JSON.stringify([...unlockedLevels].sort((a, b) => a - b)));
          localStorage.removeItem(legacyStorageKey);
        } catch (error) {
          console.warn("U-pic could not save level progress; unlocks will last for this session.", error);
        }
      }

      function loadProgress() {
        try {
          const savedProgress = localStorage.getItem(progressStorageKey);
          if (savedProgress !== null) {
            const parsed = JSON.parse(savedProgress);
            if (!Array.isArray(parsed) || parsed.some(level => !Number.isInteger(level) || level < 1 || level > buildings.length)) {
              throw new Error("Saved level progress has an invalid format.");
            }
            unlockedLevels = new Set(parsed);
          } else if (localStorage.getItem(legacyStorageKey) === "true") {
            unlockedLevels.add(1);
            saveProgress();
          }
        } catch (error) {
          console.warn("U-pic could not read saved level progress; the map will start fresh in this session.", error);
        }
      }

      // First launch of this updated build always starts at Level 1.
      // After this one-time reset, normal progress is saved between visits.
      try {
        if (localStorage.getItem(progressInitKey) !== "true") {
          unlockedLevels = new Set();
          localStorage.removeItem(progressStorageKey);
          localStorage.removeItem(legacyStorageKey);
          localStorage.setItem(progressInitKey, "true");
        } else {
          loadProgress();
        }
      } catch (error) {
        unlockedLevels = new Set();
        console.warn("U-pic will start at Level 1; browser storage is unavailable.", error);
      }

      // Hints and map-discovery rewards persist independently of level progression.
      function saveHintState() {
        try {
          localStorage.setItem(hintStorageKey, String(hints));
          localStorage.setItem(exploredStorageKey, JSON.stringify([...exploredRewardBuildings]));
        } catch (error) {
          console.warn("U-pic could not save hint or exploration progress.", error);
        }
      }

      function loadHintState() {
        try {
          const rawHints = localStorage.getItem(hintStorageKey);
          if (rawHints !== null) {
            const savedHints = Number(rawHints);
            if (Number.isInteger(savedHints) && savedHints >= 0 && savedHints <= 5) hints = savedHints; // up to 5 with trivia bonus hints
          }
          const savedExploration = JSON.parse(localStorage.getItem(exploredStorageKey) || "[]");
          if (Array.isArray(savedExploration)) {
            exploredRewardBuildings = new Set(savedExploration.filter(id => buildings.some(building => building.id === id)));
          }
        } catch (error) {
          console.warn("U-pic could not read saved hint or exploration progress.", error);
        }
      }

      function claimExplorationReward(building) {
        if (exploredRewardBuildings.has(building.id)) {
          return "You've already collected this building's exploration reward.";
        }
        if (hints >= 3) {
          return "Building discovered! Your hint pouch is full. Spend a hint, then return here to collect this building's +1 hint reward.";
        }
        hints += 1;
        exploredRewardBuildings.add(building.id);
        saveHintState();
        if (activeBuilding) {
          renderPuzzle();
        } else {
          document.getElementById("hint-count").textContent = String(hints);
          document.getElementById("header-hint-count").textContent = String(hints);
          hintButton.disabled = hints <= 0;
        }
        return `Discovery reward: +1 hint! You now have ${hints}/3 hints.`;
      }

      loadHintState();
      loadEngagementState();

      // Rotating answers (playtest: puzzles felt too easy once you knew the word). Each building has
      // several words that fit its pictures; a different one is picked each time the level is played.
      const lastAnswerKey = "u-pic-last-answer-v1";
      function pickAnswer(building) {
        const pool = building.answers && building.answers.length ? building.answers : [building.answer];
        let last = {};
        try { last = JSON.parse(localStorage.getItem(lastAnswerKey) || "{}") || {}; } catch (e) { last = {}; }
        const options = pool.filter(word => word !== last[building.id]);
        const choice = (options.length ? options : pool)[Math.floor(Math.random() * (options.length || pool.length))];
        last[building.id] = choice;
        try { localStorage.setItem(lastAnswerKey, JSON.stringify(last)); } catch (e) { /* session only */ }
        return choice;
      }

      function answer() {
        return activeBuilding.answer;
      }

      function pickClues(building, setIndex = 0) {
        // Playtest fix: draw a fresh random mix of the eight curated photos each time (and on every swap),
        // avoiding the photos currently on screen, instead of two fixed sets of four.
        const onScreen = new Set((typeof displayedClues !== "undefined" && displayedClues ? displayedClues : []).map(clue => clue.image));
        const fresh = building.clues.filter(clue => !onScreen.has(clue.image));
        const pool = fresh.length >= 3 ? fresh : building.clues;
        const withPhoto = building.photo && !window.UPIC_MISSIONS; // v2 shows the building photo on the mission card instead
        const count = withPhoto ? 3 : 4;
        // Fairness: when this round's word is only shown by some pictures, at least 2 of them are on screen.
        const support = building.answerClues && building.answerClues[building.answer];
        let set;
        if (support) {
          const supporting = shuffled(support.map(i => building.clues[i]).filter(c => pool.includes(c)));
          const first = supporting.slice(0, Math.min(2, supporting.length));
          set = first.concat(shuffled(pool.filter(c => !first.includes(c))).slice(0, count - first.length));
        } else {
          set = shuffled(pool).slice(0, count);
        }
        if (withPhoto) set.push(building.photo); // keep one real building photo in every set
        return shuffled(set);
      }


      function startLevel(level) {
        const building = buildings.find(item => item.level === level);
        const highestUnlocked = Math.max(0, ...unlockedLevels);
        // Free route (playtest upgrade): any building can be played in any order.
        if (!building) {
          console.warn(`U-pic cannot start locked Level ${level}.`);
          return;
        }
        // Trivia checkpoint (playtest: trivia was easy to skip). wallet.js decides if one is due.
        if (window.UPic && typeof window.UPic.gate === "function" && window.UPic.gate(building)) return;
        activeBuilding = building;
        selectedMapBuilding = building;
        levelSolved = false;
        building.answer = pickAnswer(building);
        document.dispatchEvent(new CustomEvent("upic:levelstart", { detail: { building } }));
        // Hints carry over between levels. The player starts with 3 on a fresh game.
        userLetters = Array(answer().length).fill("");
        hintedLetters = Array(answer().length).fill("");
        keyboardSelections = Array(answer().length).fill(null);
        displayedClueSet = 0;
        displayedClues = pickClues(building, displayedClueSet);
        const swapButton = document.getElementById("swap-button");
        swapButton.textContent = "⟳ Swap pictures";
        setStatus("", "");
        createKeyboard();
        document.getElementById("level-badge").setAttribute("aria-label", `Level ${building.level}`);
        document.querySelector("#level-badge .level-number").textContent = String(building.level);
        document.getElementById("puzzle-title").textContent = `Level ${building.level}: ${building.name}`;
        showPage("game");
      }

      function updateArrival(building, arrived) {
        const eyebrow = document.getElementById("map-arrival-eyebrow");
        const title = document.getElementById("map-arrival-title");
        const copy = document.getElementById("map-arrival-copy");
        const playButton = document.getElementById("map-play-button");
        const detailsButton = document.getElementById("map-details-button");
        if (!building) {
          const doneCount = unlockedLevels.size;
          if (doneCount >= buildings.length) {
            eyebrow.textContent = "Campus complete";
            title.textContent = "🎓 Congratulations on completing the map!";
            // playful voice (playtest upgrade)
            copy.textContent = "You officially know campus better than some upper-year students. Tap any building to revisit it or replay a level.";
          } else {
            const nextLevel = Math.max(0, ...unlockedLevels) + 1;
            eyebrow.textContent = "Your campus adventure";
            title.textContent = doneCount ? `${doneCount} of ${buildings.length} buildings unlocked` : "Ready to explore?";
            copy.textContent = `Pick any building to play next${doneCount ? "" : " (Level " + nextLevel + " is a good place to start)"}. Your campus guide will walk there.`;
          }
          playButton.hidden = true;
          detailsButton.hidden = true;
          document.getElementById("treasure-search-button").hidden = true;
          document.getElementById("trivia-open-button").hidden = true;
          return;
        }
        const buildingUnlocked = unlockedLevels.has(building.level);
        eyebrow.textContent = arrived ? `Level ${building.level}${buildingUnlocked ? " · Completed" : ""}` : "On the way";
        title.textContent = arrived ? building.name : `Walking to ${building.name}...`;
        copy.textContent = !arrived
          ? "Your campus guide is on the way. The level will be ready to play when they arrive."
          : buildingUnlocked
            ? building.description
            : `🔒 Building information is locked. Solve the ${building.name} picture puzzle to reveal its description and facts.`;
        const nextPlayableLevel = Math.max(0, ...unlockedLevels) + 1;
        const canPlay = true; // free route: every building is playable
        playButton.textContent = unlockedLevels.has(building.level)
          ? `▶  Replay Level ${building.level}`
          : `▶  Play Level ${building.level}`;
        playButton.hidden = !arrived || !canPlay;
        detailsButton.hidden = !arrived || !buildingUnlocked;
        detailsButton.textContent = "Building information";
        document.getElementById("treasure-search-button").hidden = !arrived;
        document.getElementById("trivia-open-button").hidden = !arrived;
      }

      function travelToBuilding(building) {
        selectedMapBuilding = building;
        const character = document.getElementById("map-character");
        const sequence = ++travelSequence;
        window.clearTimeout(travelTimer);
        updateArrival(building, false);
        character.classList.add("walking");
        character.style.left = `${building.left + building.width / 2}%`;
        character.style.top = `${building.top + building.height / 2}%`;
        const delay = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 760;
        travelTimer = window.setTimeout(() => {
          if (sequence !== travelSequence) return;
          character.classList.remove("walking");
          updateArrival(building, true);
          const rewardMessage = claimExplorationReward(building);
          recordDailyVisit(building);
          const arrivalCopy = document.getElementById("map-arrival-copy");
          if (unlockedLevels.has(building.level)) {
            // Reveal the building description only after its main puzzle is solved.
            arrivalCopy.textContent = building.description;
          } else {
            // Exploration rewards must never reveal locked building information.
            arrivalCopy.textContent = `🔒 Building information is locked. Solve the Level ${building.level} main picture puzzle to reveal this building's description and facts. ${rewardMessage}`;
          }
          const treasureButton = document.getElementById("treasure-search-button");
          treasureButton.hidden = false;
          treasureButton.disabled = foundTreasures.has(building.id);
          treasureButton.textContent = foundTreasures.has(building.id) ? "✓ Treasure collected" : "🔎 Find hidden treasure";
          document.getElementById("trivia-open-button").hidden = false;
        }, delay);
      }

      function showPage(name) {
        const target = document.getElementById(name + "-page");
        if (!target) return;
        closeMenu();

        if (name === "game") {
          // Keep the campus map active underneath the puzzle modal.
          document.getElementById("map-page").classList.add("active");
          target.classList.add("active");
          renderPuzzle();
          if (!tutorialSeen) window.setTimeout(() => startTutorialTour(), 360);
          return;
        }

        // Returning to the map closes the puzzle overlay without resetting map state.
        pages.forEach(page => page.classList.toggle("active", page === target));
        if (name === "map") renderMap();
        window.scrollTo({ top: 0, behavior: "smooth" });
      }

      function positionTourCard(target) {
        const targetRect = target.getBoundingClientRect();
        const cardRect = tourCard.getBoundingClientRect();
        const left = Math.max(16, Math.min(window.innerWidth - cardRect.width - 16, targetRect.left + targetRect.width / 2 - cardRect.width / 2));
        const belowTop = targetRect.bottom + 16;
        const aboveTop = targetRect.top - cardRect.height - 16;
        const top = belowTop + cardRect.height <= window.innerHeight - 12
          ? belowTop
          : aboveTop >= 12 ? aboveTop : Math.max(12, Math.min(window.innerHeight - cardRect.height - 12, (window.innerHeight - cardRect.height) / 2));
        tourCard.style.left = `${left}px`;
        tourCard.style.top = `${top}px`;
      }

      function renderTutorialStep() {
        document.querySelectorAll(".tour-highlight").forEach(element => element.classList.remove("tour-highlight"));
        const step = tourSteps[tourStepIndex];
        const target = document.querySelector(step.selector);
        if (!target) {
          finishTutorialTour();
          return;
        }
        // Do not scroll the puzzle behind the tutorial. The guide card stays centred
        // in the viewport so it cannot be pushed off-screen by a highlighted control.
        target.classList.add("tour-highlight");
        document.getElementById("tour-count").textContent = `STEP ${tourStepIndex + 1} OF ${tourSteps.length}`;
        document.getElementById("tour-icon").textContent = step.icon;
        document.getElementById("tour-title").textContent = step.title;
        document.getElementById("tour-copy").textContent = step.copy;
        document.getElementById("tour-back").disabled = tourStepIndex === 0;
        document.getElementById("tour-next").textContent = tourStepIndex === tourSteps.length - 1 ? "Start playing" : "Next";
        tourCard.hidden = false;
        tourCard.style.left = "50%";
        tourCard.style.top = "50%";
        tourCard.style.transform = "translate(-50%, -50%)";
      }

      function startTutorialTour(force = false) {
        if ((!force && tutorialSeen) || !document.getElementById("game-page").classList.contains("active")) return;
        tourStepIndex = 0;
        tourBackdrop.classList.add("open");
        tourBackdrop.setAttribute("aria-hidden", "false");
        renderTutorialStep();
        document.getElementById("tour-next").focus();
      }

      function finishTutorialTour() {
        tourBackdrop.classList.remove("open");
        tourBackdrop.setAttribute("aria-hidden", "true");
        tourCard.hidden = true;
        document.querySelectorAll(".tour-highlight").forEach(element => element.classList.remove("tour-highlight"));
        tutorialSeen = true;
        try {
          localStorage.setItem(tutorialStorageKey, "true");
        } catch (error) {
          console.warn("U-pic could not save tutorial status; the guide may appear again next time.", error);
        }
      }

      function renderPuzzle() {
        grid.innerHTML = "";
        displayedClues.forEach((clue, index) => {
          const card = document.createElement("div");
          card.className = "clue-card";
          if (clue.credit) card.classList.add("building-photo-card");
          card.setAttribute("role", "img");
          card.setAttribute("aria-label", clue.caption);
          const photo = document.createElement("img");
          photo.className = "clue-photo";
          photo.src = clue.image;
          photo.alt = clue.caption;
          photo.loading = "eager";
          photo.referrerPolicy = "no-referrer";
          photo.addEventListener("error", () => {
            card.classList.add("photo-unavailable");
            photo.remove();
            const fallback = document.createElement("span");
            fallback.className = "photo-fallback";
            fallback.textContent = "Photo unavailable";
            card.appendChild(fallback);
          }, { once: true });
          card.appendChild(photo);
          const caption = document.createElement("span");
          caption.className = "clue-caption";
          caption.textContent = clue.caption;
          card.appendChild(caption);
          if (clue.credit) {
            const credit = document.createElement(clue.source ? "a" : "span");
            credit.className = "clue-credit";
            credit.textContent = clue.credit;
            if (clue.source) {
              credit.href = clue.source;
              credit.target = "_blank";
              credit.rel = "noopener noreferrer";
            }
            card.appendChild(credit);
          }
          grid.appendChild(card);
        });
        renderSlots();
        renderKeyboard();
        updateProgress();
      }

      function renderSlots() {
        slots.innerHTML = "";
        answer().split("").forEach((letter, index) => {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "letter-slot";
          button.setAttribute("aria-label", `Answer letter ${index + 1}${hintedLetters[index] ? ", revealed" : userLetters[index] ? ", tap to remove" : ", empty"}`);
          const shown = hintedLetters[index] || userLetters[index];
          if (hintedLetters[index]) button.classList.add("hinted");
          else if (userLetters[index]) button.classList.add("filled");
          button.textContent = shown.toUpperCase();
          button.disabled = levelSolved || Boolean(hintedLetters[index]) || !userLetters[index];
          button.addEventListener("click", () => {
            if (!hintedLetters[index]) {
              userLetters[index] = "";
              keyboardSelections[index] = null;
              setStatus("", "");
              renderSlots();
              renderKeyboard();
            }
          });
          slots.appendChild(button);
        });
        hintCount.textContent = String(hints);
        document.getElementById("header-hint-count").textContent = String(hints);
        hintButton.disabled = hints <= 0 || levelSolved;
        document.getElementById("swap-button").disabled = levelSolved;
      }

      function createKeyboard() {
        const answerLetters = answer().toLowerCase().split("");
        // Keep every answer character (including duplicates) and add five
        // distractors that cannot replace a required character.
        const requiredCounts = answerLetters.reduce((counts, letter) => {
          counts[letter] = (counts[letter] || 0) + 1;
          return counts;
        }, {});
        const distractorPool = [..."abcdefghijklmnopqrstuvwxyz"].filter(letter => !requiredCounts[letter]);
        const distractors = shuffled(distractorPool).slice(0, Math.min(10, 2 + activeBuilding.level)); // playtest fix: later levels add more decoy letters
        keyboardTiles = shuffled([...answerLetters, ...distractors]);
        const availableCounts = keyboardTiles.reduce((counts, letter) => {
          counts[letter] = (counts[letter] || 0) + 1;
          return counts;
        }, {});
        if (!answerLetters.every(letter => availableCounts[letter] > 0)) {
          throw new Error(`Keyboard is missing a required letter for Level ${activeBuilding.level}.`);
        }
        keyboardSelections = Array(answer().length).fill(null);
        hintedLetters.forEach((letter, slot) => {
          if (!letter) return;
          const keyIndex = keyboardTiles.findIndex((key, index) => key === letter && !keyboardSelections.includes(index));
          if (keyIndex >= 0) keyboardSelections[slot] = keyIndex;
        });
        renderKeyboard();
      }

      function renderKeyboard() {
        keyboard.innerHTML = "";
        keyboardTiles.forEach((letter, index) => {
          const button = document.createElement("button");
          button.type = "button";
          button.className = "keyboard-key";
          button.textContent = letter.toUpperCase();
          button.setAttribute("aria-label", `Choose letter ${letter.toUpperCase()}`);
          button.disabled = levelSolved || keyboardSelections.includes(index) || userLetters.filter(Boolean).length + hintedLetters.filter(Boolean).length >= answer().length;
          button.addEventListener("click", () => selectKeyboardKey(index));
          keyboard.appendChild(button);
        });
      }

      function selectKeyboardKey(keyIndex) {
        if (levelSolved || keyboardSelections.includes(keyIndex)) return;
        const slot = userLetters.findIndex((value, index) => !hintedLetters[index] && !value);
        if (slot < 0) return;
        userLetters[slot] = keyboardTiles[keyIndex];
        keyboardSelections[slot] = keyIndex;
        setStatus("", "");
        renderSlots();
        renderKeyboard();
        if (userLetters.every((letter, index) => Boolean(letter || hintedLetters[index]))) submitAnswer();
      }

      function updateProgress() {
        const count = unlockedLevels.size;
        document.getElementById("map-count").textContent = `${count} / 8`;
        const explorationCount = document.getElementById("exploration-count");
        if (explorationCount) explorationCount.textContent = `${exploredRewardBuildings.size} / 8`;
      }

      function resetMapProgress() {
        if (!window.confirm("Reset your map progress? All progress will be lost, and you will be able to play all levels again. This cannot be undone.")) return;
        try {
          localStorage.removeItem(progressStorageKey);
          localStorage.removeItem(legacyStorageKey);
        } catch (error) {
          console.warn("U-pic could not clear saved progress; the map is reset for this session only.", error);
        }
        unlockedLevels.clear();
        document.dispatchEvent(new CustomEvent("upic:reset"));
        exploredRewardBuildings.clear();
        foundTreasures.clear();
        dailyQuestState = { date: todayKey(), visited: [], treasureFound: false, triviaAnswered: false, rewardClaimed: false };
        saveEngagementState();
        levelSolved = false;
        hints = 3;
        saveHintState();
        activeBuilding = buildings[0];
        userLetters = Array(answer().length).fill("");
        hintedLetters = Array(answer().length).fill("");
        keyboardSelections = Array(answer().length).fill(null);
        displayedClueSet = 0;
        displayedClues = pickClues(activeBuilding, displayedClueSet);
        document.getElementById("swap-button").textContent = "⟳ Swap pictures";
        selectedMapBuilding = null;
        window.clearTimeout(travelTimer);
        travelSequence += 1;
        const character = document.getElementById("map-character");
        character.classList.remove("walking");
        character.style.left = "50%";
        character.style.top = "53%";
        updateArrival(null);
        createKeyboard();
        renderPuzzle();
        closeMenu();
        showPage("map");
      }

      function renderMap() {
        mapNodes.innerHTML = "";
        const nextPlayableLevel = Math.max(0, ...unlockedLevels) + 1;
        buildings.forEach(building => {
          const isUnlocked = unlockedLevels.has(building.level);
          const isPlayable = !isUnlocked; // free route: every locked building is playable
          const button = document.createElement("button");
          button.type = "button";
          button.dataset.id = building.id;
          const hasExplorationReward = exploredRewardBuildings.has(building.id);
          button.className = `map-hotspot ${isUnlocked ? "unlocked" : isPlayable ? "playable" : "locked"}${hasExplorationReward ? " explored" : ""}`;
          button.style.left = `${building.left}%`;
          button.style.top = `${building.top}%`;
          button.style.width = `${building.width}%`;
          button.style.height = `${building.height}%`;
          button.style.setProperty("--label-top", `${building.labelTop}%`);
          button.setAttribute("aria-label", isUnlocked
            ? `Level ${building.level}, ${building.name}, unlocked. Select to travel there.`
            : isPlayable ? `Level ${building.level}, available to play.` : `Level ${building.level}, locked`);
          // Every building can be visited for exploration; locked buildings remain unplayable.
          button.disabled = false;
          button.title = exploredRewardBuildings.has(building.id)
            ? `${building.name} — explored`
            : `${building.name} — visit to discover this place and earn a hint`;
          button.addEventListener("pointerenter", event => {
            if (event.pointerType === "mouse") button.style.scale = "1.055";
          });
          button.addEventListener("pointerleave", event => {
            if (event.pointerType === "mouse") button.style.scale = "";
          });
          const label = document.createElement("span");
          label.className = "map-hotspot-label";
          label.textContent = hasExplorationReward
            ? `✓ ${building.name}`
            : isUnlocked ? building.name : isPlayable ? `▶ Level ${building.level}` : `🔒 Level ${building.level}`;
          button.appendChild(label);
          button.addEventListener("click", () => travelToBuilding(building));
          mapNodes.appendChild(button);
        });
        updateProgress();
        document.dispatchEvent(new CustomEvent("upic:maprender"));
      }

      function getAudioContext() {
        if (!window.AudioContext) {
          audioStatus.textContent = "Audio is not supported in this browser.";
          return null;
        }
        if (!audioContext) audioContext = new window.AudioContext();
        return audioContext;
      }

      function playTone(frequency, duration = 0.12) {
        if (!audioPreferences.effects) return;
        const context = getAudioContext();
        if (!context) return;
        if (context.state === "suspended") context.resume().catch(error => console.warn("U-pic audio could not start.", error));
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = "sine";
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0.0001, context.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.12, context.currentTime + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + duration);
        oscillator.connect(gain);
        gain.connect(context.destination);
        oscillator.start();
        oscillator.stop(context.currentTime + duration);
      }

      async function startAmbientMusic() {
        const context = getAudioContext();
        if (!context) {
          musicToggle.checked = false;
          audioPreferences.music = false;
          saveAudioPreferences();
          return;
        }
        if (context.state === "suspended") await context.resume();
        if (musicOscillators.length) return;
        musicGain = context.createGain();
        musicGain.gain.setValueAtTime(0.0001, context.currentTime);
        musicGain.gain.exponentialRampToValueAtTime(0.018, context.currentTime + 1);
        musicGain.connect(context.destination);
        musicOscillators = [130.81, 164.81].map(frequency => {
          const oscillator = context.createOscillator();
          oscillator.type = "sine";
          oscillator.frequency.value = frequency;
          oscillator.connect(musicGain);
          oscillator.start();
          return oscillator;
        });
      }

      function stopAmbientMusic() {
        if (!musicOscillators.length || !audioContext || !musicGain) return;
        musicGain.gain.setTargetAtTime(0.0001, audioContext.currentTime, 0.15);
        const oscillators = musicOscillators;
        musicOscillators = [];
        window.setTimeout(() => oscillators.forEach(oscillator => oscillator.stop()), 700);
      }

      function saveAudioPreferences() {
        try {
          localStorage.setItem(audioStorageKey, JSON.stringify(audioPreferences));
        } catch (error) {
          console.warn("U-pic could not save audio preferences; settings will last for this session.", error);
        }
      }

      function updateAudioSettings() {
        effectsToggle.checked = audioPreferences.effects;
        musicToggle.checked = audioPreferences.music;
        audioStatus.textContent = `Sound effects ${audioPreferences.effects ? "on" : "off"} · Music ${audioPreferences.music ? "on" : "off"}`;
      }

      function closeMenu() {
        menuPanel.hidden = true;
        menuToggle.setAttribute("aria-expanded", "false");
        menuToggle.setAttribute("aria-label", "Open menu");
      }

      const slotHelp = document.getElementById("slot-help");
      const slotHelpDefault = slotHelp ? slotHelp.textContent : "";
      function setStatus(message, kind) {
        status.textContent = message;
        status.className = "status-message" + (kind ? " " + kind : "");
        // Show guess feedback right under the letter slots too, so it's visible without scrolling on phones.
        if (slotHelp) {
          const showHere = kind === "near" || kind === "error";
          slotHelp.textContent = showHere ? message : slotHelpDefault;
          slotHelp.classList.toggle("guess-feedback", showHere);
          slotHelp.classList.toggle("near", kind === "near");
        }
      }

      function resetEnteredLetters() {
        userLetters = Array(answer().length).fill("");
        keyboardSelections = hintedLetters.map(() => null);
        hintedLetters.forEach((letter, slot) => {
          if (!letter) return;
          const keyIndex = keyboardTiles.findIndex((key, index) => key === letter && !keyboardSelections.includes(index));
          if (keyIndex >= 0) keyboardSelections[slot] = keyIndex;
        });
        renderSlots();
        renderKeyboard();
      }

      function useHint() {
        if (hints <= 0 || levelSolved) return;
        const choices = answer().split("").map((letter, index) => ({ letter, index })).filter(item => !hintedLetters[item.index]);
        if (!choices.length) return;
        const choice = choices[Math.floor(Math.random() * choices.length)];
        const availableKey = keyboardTiles.findIndex((letter, index) =>
          letter === choice.letter && !keyboardSelections.some((selection, slot) => slot !== choice.index && selection === index)
        );
        hintedLetters[choice.index] = choice.letter;
        userLetters[choice.index] = "";
        keyboardSelections[choice.index] = availableKey >= 0 ? availableKey : null;
        hints -= 1;
        saveHintState();
        playTone(620);
        setStatus(`Letter ${choice.index + 1} revealed. Keep going!`, "");
        renderSlots();
        renderKeyboard();
      }

      // Free route: the next building the player hasn't solved yet, counting on from the current level.
      function nextUnsolvedBuilding(fromLevel) {
        const ordered = [...buildings].sort((a, b) => a.level - b.level);
        return ordered.find(b => b.level > fromLevel && !unlockedLevels.has(b.level))
          || ordered.find(b => !unlockedLevels.has(b.level))
          || null;
      }
      let checkingGuess = false;
      function submitAnswer() {
        if (levelSolved || checkingGuess) return;
        const solution = answer();
        const guess = solution.split("").map((letter, index) => hintedLetters[index] || userLetters[index]).join("");
        if (guess.length !== solution.length || guess.split("").some(letter => !letter)) {
          setStatus("Fill in all the letters before you submit.", "error");
          return;
        }
        // Another word from this building's list that fits the same slots also counts.
        if (guess === solution || (activeBuilding.answers || []).includes(guess)) {
          unlockedLevels.add(activeBuilding.level);
          levelSolved = true;
          const hintsBeforeReward = hints;
          hints = Math.max(hints, Math.min(3, hints + 1)); // never removes trivia bonus hints
          const earnedHint = hints > hintsBeforeReward;
          saveHintState();
          saveProgress();
          document.dispatchEvent(new CustomEvent("upic:unlock", { detail: { building: activeBuilding } }));
          renderPuzzle();
          renderMap();
          selectedMapBuilding = activeBuilding;
          updateArrival(activeBuilding, true);
          document.getElementById("win-title").textContent = activeBuilding.name;
          document.getElementById("win-copy").textContent = earnedHint
            ? `You completed Level ${activeBuilding.level} and unlocked this building on your UVic campus map. You earned 1 bonus hint! You now have ${hints} hint${hints === 1 ? "" : "s"}.`
            : `You completed Level ${activeBuilding.level} and unlocked this building on your UVic campus map. Your hint inventory is full (${hints}/3).`;
          const nextButton = document.getElementById("win-next-button");
          const nextUnsolved = nextUnsolvedBuilding(activeBuilding.level);
          nextButton.hidden = !nextUnsolved;
          if (nextUnsolved) nextButton.textContent = `Play next: ${nextUnsolved.name}`;
          openModal(winModal);
        } else {
          // Near-miss feedback (playtest finding): show which letters are already in the right spot
          // before clearing, so good reasoning is rewarded instead of looking like any wrong answer.
          const rightSpots = solution.split("").map((letter, index) => guess[index] === letter);
          const rightCount = rightSpots.filter(Boolean).length;
          const total = solution.length;
          let message;
          if (rightCount === 0) message = "Not quite. Even fourth-years get lost sometimes! None of those letters are in the right spot, so try a different word.";
          else if (rightCount >= Math.ceil(total / 2)) message = `So close! ${rightCount} of ${total} letters are in the right spot. Keep the same idea and try again.`;
          else message = `Not quite, but ${rightCount} of ${total} letters ${rightCount === 1 ? "is" : "are"} in the right spot. Try again.`;
          setStatus(message, rightCount >= Math.ceil(total / 2) ? "near" : "error");
          checkingGuess = true;
          [...slots.children].forEach((slot, index) => slot.classList.add(rightSpots[index] ? "right-spot" : "wrong-spot"));
          keyboard.classList.add("checking");
          const shell = document.querySelector("#game-page .game-shell");
          shell.classList.remove("wrong-answer");
          window.requestAnimationFrame(() => shell.classList.add("wrong-answer"));
          window.setTimeout(() => {
            checkingGuess = false;
            keyboard.classList.remove("checking");
            if (levelSolved) return;
            resetEnteredLetters();
          }, 1500);
        }
      }

      function swapPictures() {
        if (levelSolved || !activeBuilding) return;
        displayedClueSet = displayedClueSet === 0 ? 1 : 0;
        displayedClues = pickClues(activeBuilding, displayedClueSet);
        resetEnteredLetters();
        const swapButton = document.getElementById("swap-button");
        swapButton.textContent = "⟳ Swap pictures";
        playTone(440);
        renderPuzzle();
        setStatus("New pictures! The answer stays the same.", "");
      }

      function openModal(modal) {
        modal.classList.add("open");
        modal.setAttribute("aria-hidden", "false");
        modal.querySelector(".modal-close").focus();
      }

      function closeModal(modal) {
        modal.classList.remove("open");
        modal.setAttribute("aria-hidden", "true");
      }

      function openBuilding(building) {
        if (!unlockedLevels.has(building.level)) {
          updateArrival(building, true);
          return;
        }
        document.getElementById("building-modal-label").textContent = `Level ${building.level} · Building unlocked`;
        document.getElementById("building-modal-icon").textContent = building.icon;
        document.getElementById("building-modal-title").textContent = building.name;
        document.getElementById("building-modal-copy").textContent = building.description;
        const modalImageWrap = document.getElementById("building-modal-image-wrap");
        const modalImage = document.getElementById("building-modal-image");
        const modalCredit = document.getElementById("building-modal-credit");
        if (building.photo) {
          modalImageWrap.hidden = false;
          modalImage.referrerPolicy = "no-referrer";
          modalImage.src = building.photo.image;
          modalImage.alt = building.photo.caption;
          modalCredit.textContent = building.photo.credit || "";
          if (building.photo.source) {
            modalCredit.href = building.photo.source;
            modalCredit.hidden = false;
          } else {
            modalCredit.removeAttribute("href");
            modalCredit.hidden = !building.photo.credit;
          }
        } else {
          modalImageWrap.hidden = true;
          modalImage.removeAttribute("src");
          modalImage.alt = "";
          modalCredit.textContent = "";
          modalCredit.hidden = true;
          modalCredit.removeAttribute("href");
        }
        const facts = document.getElementById("building-modal-facts");
        facts.replaceChildren(...building.facts.map(fact => {
          const item = document.createElement("li");
          item.textContent = fact;
          return item;
        }));
        openModal(buildingModal);
      }

      document.querySelectorAll("[data-page]").forEach(button => {
        button.addEventListener("click", () => showPage(button.dataset.page));
      });
      menuToggle.addEventListener("click", () => {
        const willOpen = menuPanel.hidden;
        menuPanel.hidden = !willOpen;
        menuToggle.setAttribute("aria-expanded", String(willOpen));
        menuToggle.setAttribute("aria-label", willOpen ? "Close menu" : "Open menu");
        if (willOpen && audioPreferences.music) {
          startAmbientMusic().catch(error => {
            audioStatus.textContent = "Could not start ambient music.";
            console.warn("U-pic ambient music could not start.", error);
          });
        }
      });
      document.addEventListener("click", event => {
        if (!event.target.closest(".menu-wrap")) closeMenu();
      });
      document.getElementById("settings-open").addEventListener("click", () => {
        closeMenu();
        updateAudioSettings();
        openModal(settingsModal);
      });
      document.getElementById("reset-map").addEventListener("click", resetMapProgress);
      document.getElementById("game-help-button").addEventListener("click", () => startTutorialTour(true));
      document.getElementById("tour-next").addEventListener("click", () => {
        if (tourStepIndex === tourSteps.length - 1) finishTutorialTour();
        else {
          tourStepIndex += 1;
          renderTutorialStep();
        }
      });
      document.getElementById("tour-back").addEventListener("click", () => {
        if (tourStepIndex > 0) {
          tourStepIndex -= 1;
          renderTutorialStep();
        }
      });
      document.getElementById("tour-skip").addEventListener("click", finishTutorialTour);
      tourBackdrop.addEventListener("click", finishTutorialTour);
      window.addEventListener("resize", () => {
        if (tourBackdrop.classList.contains("open")) {
          const target = document.querySelector(tourSteps[tourStepIndex].selector);
          if (target) positionTourCard(target);
        }
      });
      document.getElementById("settings-done").addEventListener("click", () => closeModal(settingsModal));
      effectsToggle.addEventListener("change", () => {
        audioPreferences.effects = effectsToggle.checked;
        saveAudioPreferences();
        updateAudioSettings();
        if (audioPreferences.effects) playTone(660);
      });
      musicToggle.addEventListener("change", async () => {
        audioPreferences.music = musicToggle.checked;
        saveAudioPreferences();
        updateAudioSettings();
        try {
          if (audioPreferences.music) await startAmbientMusic();
          else stopAmbientMusic();
        } catch (error) {
          audioPreferences.music = false;
          musicToggle.checked = false;
          saveAudioPreferences();
          audioStatus.textContent = "Could not start ambient music.";
          console.warn("U-pic ambient music could not start.", error);
        }
      });
      hintButton.addEventListener("click", useHint);
      document.getElementById("swap-button").addEventListener("click", swapPictures);
      document.getElementById("win-map-button").addEventListener("click", () => {
        closeModal(winModal);
        showPage("map");
      });
      document.getElementById("win-next-button").addEventListener("click", () => {
        closeModal(winModal);
        const nextUnsolved = nextUnsolvedBuilding(activeBuilding.level);
        if (nextUnsolved) startLevel(nextUnsolved.level);
      });
      document.getElementById("map-play-button").addEventListener("click", () => {
        if (selectedMapBuilding) startLevel(selectedMapBuilding.level);
      });
      document.getElementById("map-details-button").addEventListener("click", () => {
        if (selectedMapBuilding) openBuilding(selectedMapBuilding);
      });
      document.getElementById("treasure-search-button").addEventListener("click", searchForTreasure);
      document.getElementById("trivia-open-button").addEventListener("click", openTrivia);
      document.getElementById("daily-quest-open").addEventListener("click", openDailyQuests);
      document.getElementById("treasure-open").addEventListener("click", () => {
        if (selectedMapBuilding) openTreasurePuzzle();
        else openActivityModal("Hidden treasures", "Explore the map", activityText("p", "activity-intro", "Choose a building on the map, travel there, and solve its four-picture treasure puzzle."));
      });
      document.getElementById("trivia-open").addEventListener("click", () => {
        if (selectedMapBuilding) openTrivia();
        else openActivityModal("Campus trivia", "Explore the map", activityText("p", "activity-intro", "Choose a building on the map and open its trivia question after arriving."));
      });
      document.getElementById("activity-modal-close").addEventListener("click", closeActivityModal);
      document.getElementById("activity-modal").addEventListener("click", event => {
        if (event.target.id === "activity-modal") closeActivityModal();
      });
      document.addEventListener("keydown", event => {
        if (event.key === "Escape") closeActivityModal();
      });
      document.getElementById("modal-done").addEventListener("click", () => closeModal(buildingModal));
      document.querySelectorAll(".modal-close").forEach(button => {
        button.addEventListener("click", () => closeModal(button.closest(".building-modal, .win-modal")));
      });
      [buildingModal, winModal, settingsModal].forEach(modal => {
        modal.addEventListener("click", event => {
          if (event.target === modal) closeModal(modal);
        });
      });
      document.addEventListener("keydown", event => {
        if (event.key === "Escape") {
          closeModal(buildingModal);
          closeModal(winModal);
          closeModal(settingsModal);
          closeMenu();
          if (tourBackdrop.classList.contains("open")) finishTutorialTour();
        }
        if (buildingModal.classList.contains("open") || winModal.classList.contains("open") || settingsModal.classList.contains("open") || tourBackdrop.classList.contains("open")) return;
      });

      // Playtest fix: laptop players can type answers on their physical keyboard.
      document.addEventListener("keydown", event => {
        if (event.ctrlKey || event.metaKey || event.altKey) return;
        if (!document.getElementById("game-page").classList.contains("active")) return;
        if (document.querySelector(".building-modal.open, .win-modal.open, #activity-modal.open, .wallet-modal.open") || tourBackdrop.classList.contains("open")) return;
        if (levelSolved) return;
        const key = event.key.toLowerCase();
        if (/^[a-z]$/.test(key)) {
          const index = keyboardTiles.findIndex((letter, i) => letter === key && !keyboardSelections.includes(i));
          if (index >= 0) { event.preventDefault(); selectKeyboardKey(index); }
          else setStatus(`There's no "${key.toUpperCase()}" tile left for this word.`, "");
        } else if (event.key === "Backspace") {
          let last = -1;
          userLetters.forEach((letter, i) => { if (letter && !hintedLetters[i]) last = i; });
          if (last >= 0) {
            event.preventDefault();
            userLetters[last] = "";
            keyboardSelections[last] = null;
            setStatus("", "");
            renderSlots();
            renderKeyboard();
          }
        }
      });

      // Small API used by wallet.js (Campus Wallet, grey map reveal, celebrations).
      window.UPic = {
        buildings,
        isUnlocked: level => unlockedLevels.has(level),
        unlockedCount: () => unlockedLevels.size,
        effectsOn: () => audioPreferences.effects,
        audio: () => getAudioContext(),
        openBuilding,
        openModal,
        closeModal,
        showPage,
        closeMenu,
        trivia: campusTrivia,
        hintCount: () => hints,
        addHint: (max = 3) => {
          if (hints >= max) return false;
          hints += 1;
          saveHintState();
          document.getElementById("hint-count").textContent = String(hints);
          document.getElementById("header-hint-count").textContent = String(hints);
          hintButton.disabled = hints <= 0;
          return true;
        },
        openActivityModal,
        activityText,
        travelTo: building => travelToBuilding(building),
        nextUnsolved: fromLevel => nextUnsolvedBuilding(fromLevel),
        startLevel: level => startLevel(level)
      };

      activeBuilding = buildings[0];
      userLetters = Array(answer().length).fill("");
      hintedLetters = Array(answer().length).fill("");
      keyboardSelections = Array(answer().length).fill(null);
      displayedClueSet = 0;
      displayedClues = pickClues(activeBuilding, displayedClueSet);
      updateArrival(null);
      updateAudioSettings();
      createKeyboard();
      renderPuzzle();
      renderMap();
      updateDailyQuestProgress();
    })();
