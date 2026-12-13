const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1].replace(/\binit\(\);\s*$/, '');

function application(savedState = {}) {
  const context = vm.createContext({
    localStorage: { getItem: () => JSON.stringify(savedState) },
  });
  vm.runInContext(script, context);
  return source => vm.runInContext(source, context);
}

test('the map code unlocks all topics without awarding mastery or XP', () => {
  const run = application({assessmentVersion:3, name:'Pilot', difficulty:'standard', xp:35});
  assert.equal(run('isUnlocked(20)'), false);
  assert.equal(run("grantMapAccess(state, '9204')"), false);
  assert.equal(run('isUnlocked(20)'), false);
  assert.equal(run("grantMapAccess(state, '9205')"), true);
  assert.equal(run('levels.every(({id}) => isUnlocked(id))'), true);
  assert.equal(run('isUnlocked(21)'), false);
  assert.equal(run('state.xp'), 35);
  assert.equal(run('state.completed.length'), 0);
  assert.equal(run('isMastered(20)'), false);
  assert.equal(run('activeLevel = levels[19]; nextOpenStage()'), 'theory');
  assert.equal(run('state.mapAccess = false; isUnlocked(20)'), false);
});

test('saved map access survives reloads without advancing the sequential route', () => {
  const run = application({assessmentVersion:3, name:'Pilot', difficulty:'standard', mapAccess:true});
  assert.equal(run('isUnlocked(20)'), true);
  assert.equal(run('currentLevelIndex()'), 0);
  assert.equal(run('isMastered(20)'), false);
});

test('every topic has five practice and three duel items with one correct option', () => {
  const run = application();
  assert.equal(run('levels.length'), 20);
  run(`for (const {id} of levels) {
    const practice = buildQuestions(id, 'practice');
    const attempts = Array.from({length:15}, (_, i) => buildQuestions(id, 'duel', i));
    if (practice.length !== 5 || attempts.some(round => round.length !== 3)) throw Error('Task count: ' + id);
    const authoredTasks = [...practice, ...attempts.flat()];
    const keys = authoredTasks.map(task => JSON.stringify([task.prompt, [...task.choices].sort()]));
    if (new Set(keys).size !== keys.length) throw Error('Repeated task: ' + id);
    if (JSON.stringify(attempts[0]) !== JSON.stringify(buildQuestions(id, 'duel', 0))) throw Error('Unstable quiz: ' + id);
    if (new Set(authoredTasks.map(task => task.correct)).size !== 4) throw Error('Unbalanced option positions: ' + id);
    for (const task of authoredTasks) {
      if (!task.prompt || !task.solution || !task.hint) throw Error('Incomplete task: ' + id);
      if (task.choices.length !== 4 || new Set(task.choices).size !== 4 ||
        task.choices[task.correct] !== task.answer) throw Error('Invalid choices: ' + task.prompt);
    }
  }`);
});

test('sample answers cover arithmetic, equations, geometry and algebra in every topic', () => {
  const run = application();
  const cases = [
    [5, '35'], [1, '0,24'], [1, '\u221210'], [5, '22'], [2, '23'],
    [4, '101'], [4, '8'], [2, '8'], [1, 'I'], [3, '(0; \u22128)'],
    [2, '24'], [3, '1 : 800000'], [4, '96'], [4, '144\u03c0 \u0441\u043c\u00b2'], [2, '117\u00b0'],
    [1, '72\u00b0'], [3, '131\u00b0'], [3, '7x + 3'], [5, '960'], [1, '8(x + 3)'],
  ];
  for (const [i, [skill, answer]] of cases.entries()) {
    assert.equal(run(`quizSkills[${i+1}][${skill-1}](8).answer`), answer, `topic ${i+1}`);
  }
});

test('legacy XP and wins are retained but outdated attempts cannot unlock a new topic', () => {
  const run = application({
    xp: 230, completed: [1, 2],
    progress: {
      1: {theory:true, training:true, practice:true, duel:true, practiceMastery:true, mastery:true},
      2: {theory:true, training:true, practice:true, duel:true},
    },
    challengeSteps: {1:{practice:2, duel:4}},
    duelAttempts: {1:{variant:2, failedRound:3}},
  });
  assert.equal(run('state.xp'), 230);
  assert.equal(run('state.assessmentVersion'), 3);
  assert.equal(run('Object.keys(state.challengeSteps).length'), 0);
  assert.equal(run('Object.keys(state.duelAttempts).length'), 0);
  assert.equal(run('getProgress(1).duel'), true);
  assert.equal(run('isMastered(1)'), false);
  assert.equal(run('isUnlocked(2)'), true);
  assert.equal(run('isUnlocked(3)'), false);
  assert.equal(run('activeLevel = levels[0]; nextOpenStage()'), 'practice');
  assert.equal(run("stageUnlocked('duel')"), false);
  assert.equal(run('state.progress[2].mastery = true; isUnlocked(3)'), false);
  assert.equal(run('state.progress[1].mastery = true; isUnlocked(3)'), true);
  assert.equal(run('currentLevelIndex()'), 2);
});

test('unfinished attempts and earned mastery survive the shorter assessment', () => {
  const run = application({
    assessmentVersion: 2, xp: 180, completed: [1],
    progress: {
      1: {theory:true, training:true, practice:true, duel:true, practiceMastery:true, mastery:true},
      2: {theory:true, training:true, practice:true, practiceMastery:true},
    },
    challengeSteps: {2:{practice:10, duel:2}},
    duelAttempts: {2:{variant:1}},
  });
  assert.equal(run('isUnlocked(2)'), true);
  assert.equal(run('isUnlocked(3)'), false);
  assert.equal(run('activeLevel = levels[1]; nextOpenStage()'), 'duel');
  assert.equal(run('state.challengeSteps[2].practice'), 5);
  assert.equal(run('state.challengeSteps[2].duel'), 2);
  assert.equal(run('state.duelAttempts[2].variant'), 1);
  assert.equal(run('state.xp'), 180);
});

test('previously solved questions can complete a shortened stage without double XP', () => {
  const run = application({
    assessmentVersion: 2, xp: 100,
    progress: {
      1: {theory:true, training:true, practice:true, practiceMastery:true},
      2: {theory:true, training:true},
    },
    challengeSteps: {1:{practice:10, duel:3}, 2:{practice:6}},
  });
  assert.equal(run('isMastered(1)'), true);
  assert.equal(run('isUnlocked(2)'), true);
  assert.equal(run('isUnlocked(3)'), false);
  assert.equal(run('state.completed.join()'), '1');
  assert.equal(run('state.xp'), 180);
  assert.equal(run("markStageComplete(state, 1, 'duel')"), false);
  assert.equal(run('state.xp'), 180);
  assert.equal(run('activeLevel = levels[1]; nextOpenStage()'), 'duel');
});

test('failure on a removed round does not award mastery or break the next attempt', () => {
  const run = application({
    assessmentVersion:2, xp:65,
    progress:{1:{theory:true, training:true, practice:true, practiceMastery:true}},
    challengeSteps:{1:{practice:10, duel:0}},
    duelAttempts:{1:{variant:5, failedRound:3}},
  });
  assert.equal(run('isUnlocked(2)'), false);
  assert.equal(run('state.duelAttempts[1].failedRound'), undefined);
  assert.equal(run('state.duelAttempts[1].variant'), 6);
  assert.equal(run('state.xp'), 65);
});

test('all twenty topics have both the original and the harder assessment', () => {
  const run = application();
  run(`for (const {id} of levels) {
    for (const [mode, practiceCount, duelCount] of [['basic', 2, 1], ['standard', 5, 3], ['hard', 2, 4]]) {
      const practice = buildQuestions(id, 'practice', 0, mode);
      const duel = buildQuestions(id, 'duel', 0, mode);
      if (practice.length !== practiceCount || duel.length !== duelCount) throw Error('Task count: ' + id + ' ' + mode);
      for (const task of [...practice, ...duel]) {
        if (!(task.prompt && task.hint && task.solution)) throw Error('Incomplete task: ' + id);
        if (mode === 'hard') {
          if (!task.fields.length || task.fields.some(([label, answer]) => !label || !parseChallengeNumber(answer))) throw Error('Bad numeric fields: ' + id);
        } else if (task.choices.length !== 4 || new Set(task.choices).size !== 4 || !task.choices[task.correct]) {
          throw Error('Invalid choices: ' + id);
        }
      }
    }
    for (let i = 0; i < 12; i++) {
      const attempt = buildQuestions(id, 'duel', i, 'hard');
      const next = buildQuestions(id, 'duel', i + 1, 'hard');
      if (attempt.some((item, j) => item.prompt === next[j].prompt || item.fields.some(([,value]) => !parseChallengeNumber(value)))) throw Error('Invalid retry: ' + id);
    }
  }`);
  assert.equal(run("buildQuestions(1, 'practice', 0, 'basic')[0].choices[1]"), '875');
  assert.equal(run("buildQuestions(1, 'duel', 0, 'hard')[0].fields[0][1]"), 95);
  assert.equal(run("buildQuestions(16, 'duel', 11, 'hard')[0].fields[1][1]"), 12);
  assert.equal(run("buildQuestions(17, 'duel', 11, 'hard')[3].fields[1][1]"), 85);
});

test('exact numeric checking handles signed fractions, decimals and invalid answers', () => {
  const run = application();
  assert.equal(run("matchesChallengeNumber(parseChallengeNumber('0,75'), '3/4')"), true);
  assert.equal(run("matchesChallengeNumber(parseChallengeNumber('\\u221212 / 4'), -3)"), true);
  assert.equal(run("matchesChallengeNumber(parseChallengeNumber('0,33'), '1/3')"), false);
  assert.equal(run("matchesChallengeNumber(parseChallengeNumber('2\\u202f400'), 2400)"), true);
  assert.equal(run("parseChallengeNumber('4/0')"), null);
});

test('registration keeps the current mode or restarts only incompatible unfinished assessments', () => {
  const run = application({
    assessmentVersion:3, name:'Pilot', xp:180, completed:[1],
    progress:{1:{mastery:true, practiceMastery:true},2:{theory:true, training:true, practice:true, practiceMastery:true}},
    challengeSteps:{1:{practice:5,duel:3},2:{practice:5,duel:2}},
    duelAttempts:{2:{variant:1}},
  });
  assert.equal(run('state.difficulty'), null);
  assert.equal(run("chooseDifficulty(state, 'unknown')"), false);
  assert.equal(run("chooseDifficulty(state, 'standard')"), true);
  assert.equal(run('state.challengeSteps[2].duel'), 2);
  assert.equal(run("chooseDifficulty(state, 'hard')"), true);
  assert.equal(run('state.difficulty'), 'hard');
  assert.equal(run('state.challengeSteps[2]'), undefined);
  assert.equal(run('state.duelAttempts[2]'), undefined);
  assert.equal(run('getProgress(2).practice'), true);
  assert.equal(run('activeLevel = levels[1]; nextOpenStage()'), 'practice');
  assert.equal(run('state.xp'), 180);
  assert.equal(run('isMastered(1)'), true);
  assert.equal(run('isUnlocked(3)'), false);
});
