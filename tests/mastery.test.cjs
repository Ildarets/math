const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1].replace(/\binit\(\);\s*$/, '');

function application(savedState = {}) {
  const context = vm.createContext({
    localStorage: {getItem: () => JSON.stringify(savedState)}
  });
  vm.runInContext(script, context);
  return source => vm.runInContext(source, context);
}

test('the textbook route contains 46 ordered topics in six chapters', () => {
  const run = application();
  assert.equal(run('levels.length'), 46);
  assert.equal(run('new Set(levels.map(level => level.title)).size'), 46);
  assert.equal(run('chapters.map(({end},i) => end - (chapters[i-1]?.end || 0)).join()'), '10,7,7,7,8,7');
  assert.equal(run('levels.every((level,i) => level.id === i + 1 && level.theory && level.formula && level.tip)'), true);
  assert.match(run('levels[0].title'), /^Рациональные числа$/);
  assert.match(run('levels[10].title'), /^Числовые промежутки$/);
  assert.match(run('levels[39].title'), /^Линейное уравнение с двумя переменными$/);
  assert.match(run('levels[45].title'), /^Линейные неравенства с двумя переменными/);
  assert.equal(run('badges.at(-1).at'), 46);
});

test('the 8th grade route contains 35 ordered topics with working generators', () => {
  const run = application();
  run("setCourse('8'); badges = buildBadges();");
  assert.equal(run('levels.length'), 35);
  assert.equal(run('chapters.map(({end},i) => end - (chapters[i-1]?.end || 0)).join()'), '6,5,5,6,6,7');
  assert.equal(run('levels.every((level,i) => level.id === i + 1 && level.theory && level.formula && level.tip)'), true);
  assert.match(run('levels[0].title'), /^Квадратный корень$/);
  assert.match(run('levels[21].title'), /^Квадратное уравнение$/);
  assert.match(run('levels[34].title'), /^Итоговый маршрут 8 класса$/);
  assert.equal(run('badges.at(-1).at'), 35);
  run(`for (const level of levels) {
    for (const n of [2,3,4,5]) {
      for (const example of [level.model(n), level.application(n)]) {
        if (!example.prompt || !example.solution || !example.fields.every(([label,value]) => label && parseChallengeNumber(value))) {
          throw Error('Invalid 8th grade example: ' + level.id);
        }
      }
    }
    for (const mode of Object.keys(DIFFICULTIES)) {
      const practice = buildQuestions(level.id,'practice',0,mode);
      const duel = buildQuestions(level.id,'duel',0,mode);
      if (practice.length !== DIFFICULTIES[mode].practice || duel.length !== DIFFICULTIES[mode].duel) {
        throw Error('Invalid 8th grade question count: ' + level.id + ' ' + mode);
      }
    }
  }`);
});

test('every topic has valid workbench examples and distinct practice and duel tasks in all modes', () => {
  const run = application();
  run(`for (const level of levels) {
    for (const n of [2,3,4,5]) {
      for (const example of [level.model(n), level.application(n)]) {
        if (!example.prompt || !example.solution || !example.fields.every(([label,value]) => label && parseChallengeNumber(value))) {
          throw Error('Invalid example: ' + level.id);
        }
      }
    }
    for (const [mode, practiceCount, duelCount] of [['basic',2,1],['standard',5,3],['hard',2,4]]) {
      const practice = buildQuestions(level.id,'practice',0,mode);
      if (practice.length !== practiceCount) throw Error('Practice count: ' + level.id);
      for (let attempt = 0; attempt < 8; attempt++) {
        const duel = buildQuestions(level.id,'duel',attempt,mode);
        const tasks = [...practice,...duel];
        if (duel.length !== duelCount || new Set(tasks.map(task => task.prompt)).size !== tasks.length) {
          throw Error('Missing or repeated item: ' + level.id + ' ' + mode + ' ' + attempt);
        }
        for (const task of tasks) {
          if (!task.solution || !task.hint) throw Error('Missing feedback: ' + level.id);
          if (mode === 'hard') {
            if (!task.fields?.every(([,value]) => parseChallengeNumber(value))) throw Error('Invalid response: ' + task.prompt);
          } else if (task.choices.length !== 4 || new Set(task.choices).size !== 4 || !task.choices[task.correct]) {
            throw Error('Ambiguous choices: ' + task.prompt);
          }
        }
      }
    }
  }`);
});

test('sample application answers are correct across the 46 topics', () => {
  const run = application();
  const expectedAtSix = [
    [8],[22],[-6,6],[1,-7],[400],[10,-16],[6,18],['30/3'],[6,15],[12,72],
    [-5,5],[6,6],[-12,6],[3,6],[6,7],[6,'13/6'],[-12],[-252],[9,10],[-216,18,21],
    [-24,10],[-48,22,19],[36,-216,252],[5,29],[4,7],[2,4,19],[-12,14],[7,-9],[2,-24],[6,9],
    [-7,7],[-18,108],[6,7],[9964,36],['-6/2','6/2'],[-6,36],[12,61],[-6,6,7],[-24,216],
    [6,5],[18,12],[6,6],[11,6],[6,8],[6,10],[10,8]
  ];
  for (const [i,expected] of expectedAtSix.entries()) {
    const actual = Array.from(run(`levels[${i}].application(6).fields.map(([,value]) => value)`));
    assert.deepEqual(actual, expected, `topic ${i+1}`);
  }
});

test('changed parameters in each topic change the answer, including in worked examples', () => {
  const run = application();
  run(`for (const level of levels) for (const family of ['model','application']) {
    const answers = Array.from({length:18}, (_,i) => answerKey(level[family](i+2).fields));
    if (new Set(answers).size !== answers.length) throw Error(level.id + ' ' + family);
  }`);
});

test('every hologram explains at least two distinct steps and includes a calculation', () => {
  const run = application();
  run(`for (const level of levels) for (const n of [2,3,4,5]) {
    const {steps,fields} = workedExample(level,n);
    const text = steps.map(step => Array.isArray(step) ? step[0] : step);
    if (steps.length < 2 || new Set(text).size !== steps.length || !text.every(Boolean)
        || !steps.some(step => Array.isArray(step) && step[1]) || !fields.length) throw Error(level.title);
  }`);
  assert.match(run("topicPlot('coordinates', 3)"), /точка \(3; 5\)/);
  assert.match(run("topicPlot('linear', 3)"), /точка \(3; 7\)/);
  assert.match(run("topicPlot('powers', 3)"), /точка \(−3; −27\)/);
});

test('8th grade topics have topic-specific hologram visuals', () => {
  const run = application();
  run("setCourse('8'); badges = buildBadges();");
  run(`for (const level of levels) {
    const visual = topicPlot(level.viz, 3);
    if (!visual || visual.length < 40) throw Error('Missing visual: ' + level.id + ' ' + level.title);
  }`);
  assert.match(run("topicPlot(levels[0].viz, 3)"), /Квадратный корень/);
  assert.match(run("topicPlot(levels[6].viz, 3)"), /Сокращение общей части/);
  assert.match(run("topicPlot(levels[23].viz, 3)"), /Дискриминант/);
  assert.doesNotMatch(run("topicPlot(levels[0].viz, 3)"), /fraction-comparison/);
});

test('no prompt or correct answer repeats across the practice, duel and replay variants of a topic', () => {
  const run = application();
  run(`for (const level of levels) for (const mode of Object.keys(DIFFICULTIES)) {
    const prompts = new Set(), answers = new Set();
    for (const stage of ['practice','duel']) for (let variant = 0; variant < QUESTION_VARIANTS; variant++) {
      const questions = buildQuestions(level.id,stage,variant,mode);
      for (const task of questions) {
        const fields = task.fields || task.choices[task.correct].split('; ').map(value => ['',value.split(': ').at(-1)]);
        const answer = answerKey(fields);
        if (prompts.has(task.prompt) || answers.has(answer)) throw Error(level.id + ' ' + mode + ': ' + task.prompt);
        prompts.add(task.prompt);
        answers.add(answer);
      }
    }
    if (prompts.size !== QUESTION_VARIANTS*(DIFFICULTIES[mode].practice+DIFFICULTIES[mode].duel)) {
      throw Error('Wrong question count: ' + level.id + ' ' + mode);
    }
  }`);
  assert.equal(run("answerKey([['x','-2/-4']])"), run("answerKey([['y','0,5']])"));
});

test('updating the question bank keeps progress but retires stale failure reviews', () => {
  const run = application({
    assessmentVersion:4, name:'Pilot', difficulty:'standard', xp:65,
    progress:{1:{theory:true,training:true,practice:true,practiceMastery:true}},
    challengeSteps:{1:{practice:5,duel:0},2:{practice:2}},
    duelAttempts:{1:{variant:2,failedRound:1},2:{variant:3}}
  });
  assert.equal(run('state.xp'),65);
  assert.equal(run('state.progress[1].practiceMastery'),true);
  assert.equal(run('state.challengeSteps[2].practice'),2);
  assert.equal(run('state.challengeSteps[1].duel'),1);
  assert.equal(run('state.duelAttempts[1].failedRound'),undefined);
  assert.equal(run('state.duelAttempts[1].variant'),3);
  assert.equal(run('state.duelAttempts[2].variant'),3);
  assert.equal(run('state.questionVersion === QUESTION_VERSION'),true);
});

test('retrying a saved duel changes the task at the failed round, not earlier progress', () => {
  const run = application({
    assessmentVersion:4,questionVersion:2,name:'Pilot',difficulty:'standard',xp:65,
    progress:{1:{theory:true,training:true,practice:true,practiceMastery:true}},
    challengeSteps:{1:{practice:5,duel:0}},
    duelAttempts:{1:{variant:1,failedRound:2}}
  });
  assert.equal(run('state.duelAttempts[1].failedRound'),2);
  const oldPrompt = run("buildQuestions(1,'duel',1)[2].prompt");
  run('resumeSavedDuel(state,1,1,2)');
  assert.equal(run('state.challengeSteps[1].duel'),2);
  assert.equal(run('state.challengeSteps[1].practice'),5);
  assert.equal(run('state.duelAttempts[1].failedRound'),undefined);
  assert.equal(run('state.duelAttempts[1].variant'),2);
  assert.notEqual(run("buildQuestions(1,'duel',state.duelAttempts[1].variant)[2].prompt"),oldPrompt);
  assert.equal(run('state.xp'),65);
  assert.equal(run('isUnlocked(2)'),false);
});

test('exact numeric checking accepts equivalent fractions and rejects invalid values', () => {
  const run = application();
  assert.equal(run("matchesChallengeNumber(parseChallengeNumber('0,75'), '3/4')"), true);
  assert.equal(run("matchesChallengeNumber(parseChallengeNumber('\\u221212 / 4'), -3)"), true);
  assert.equal(run("matchesChallengeNumber(parseChallengeNumber('0,33'), '1/3')"), false);
  assert.equal(run("matchesChallengeNumber(parseChallengeNumber('2\\u202f400'), 2400)"), true);
  assert.equal(run("parseChallengeNumber('4/0')"), null);
});

test('math rendering stacks numbers and expressions and escapes surrounding text', () => {
  const run = application();
  const format = value => run(`renderMath(${JSON.stringify(value)})`);
  const numeric = format('Вычисли: (−2/4 + 1/2) : (−1/8).');
  assert.equal((numeric.match(/class="math-fraction"/g) || []).length, 3);
  assert.match(numeric, /числитель −2, знаменатель 4/);
  assert.equal(numeric.includes('−2/4'), false);
  assert.match(format('Ответ: 7/6.'), /знаменатель 6/);
  assert.match(format('f(x) = [[a² − b|a + 5]]'), /числитель a² − b, знаменатель a \+ 5/);
  assert.doesNotMatch(format('1.25/3 или a1/2 и 1/2/26'), /class="math-fraction"/);
  assert.match(format('[[a" < b|c & d]]'), /a&quot; &lt; b, знаменатель c &amp; d/);
  assert.equal(format('x < y'), 'x &lt; y');
  assert.equal(run('levels[0].model(3).steps.length'), 3);
});

test('course content uses superscripts instead of carets, including inside fractions', () => {
  const run = application();
  assert.equal(run("powerText('x',12)"), 'x¹²');
  assert.equal(run("powerText('a',103)"), 'a¹⁰³');
  run(`for (const level of levels) {
    const content = [level.title,level.formula,level.theory,level.tip];
    for (const n of [2,3,12,25]) {
      for (const task of [level.model(n),level.application(n)]) {
        content.push(task.prompt,task.solution,...(task.steps || []).flat());
      }
    }
    if (content.some(text => text.includes(String.fromCharCode(94)))) throw Error(level.title);
  }`);
  const fractions = run('renderMath(levels[18].application(12).prompt)');
  assert.match(fractions, /числитель a¹² · a⁵, знаменатель a²/);
  assert.match(fractions, /числитель a²⁸, знаменатель a¹²/);
});

test('separate numerator and denominator fields validate whole numbers and a nonzero denominator', () => {
  const run = application();
  run(`function sampleField(top, bottom, single = null) {
    const parts = {
      '[data-number]': {value:single, disabled:single === null},
      '[data-numerator]': {value:top},
      '[data-denominator]': {value:bottom}
    };
    return readNumericField({querySelector:selector => parts[selector]});
  }`);
  assert.equal(run("matchesChallengeNumber(sampleField('−6', '8').value, '-3/4')"), true);
  assert.equal(run("matchesChallengeNumber(sampleField('0', '7').value, 0)"), true);
  assert.equal(run("sampleField('6', '0').invalid[0].value"), '0');
  assert.equal(run("sampleField('0,5', '3').invalid[0].value"), '0,5');
  assert.equal(run("matchesChallengeNumber(sampleField('', '', '0,75').value, '3/4')"), true);
});

test('coordinate plots label both axes and their positive and negative ticks', () => {
  const run = application();
  for (const type of ['coordinates', 'linear', 'direct', 'piecewise', 'powers', 'equationGraph', 'systemGraph', 'regions']) {
    const plot = run(`topicPlot('${type}', 3)`);
    for (const name of ['X','Y']) {
      const axis = plot.match(new RegExp(`<g data-${name.toLowerCase()}-axis-labels[^>]*>(.*?)</g>`))?.[1];
      assert.match(axis || '', new RegExp(`>${name}</text>`), type);
      assert.match(axis, />[1-9]\d*<\/text>/, type);
      assert.match(axis, />−[1-9]\d*<\/text>/, type);
    }
  }
  const interval = run("topicPlot('interval', 3)");
  assert.match(interval, /data-x-axis-labels/);
  assert.doesNotMatch(interval, /data-y-axis-labels/);
});

test('the map code unlocks all 46 topics without awarding mastery or XP', () => {
  const run = application({assessmentVersion:4, name:'Pilot', difficulty:'standard', xp:35});
  assert.equal(run('isUnlocked(46)'), false);
  assert.equal(run("grantMapAccess(state, '9204')"), false);
  assert.equal(run('isUnlocked(46)'), false);
  assert.equal(run("grantMapAccess(state, '9205')"), true);
  assert.equal(run('levels.every(({id}) => isUnlocked(id))'), true);
  assert.equal(run('isUnlocked(47)'), false);
  assert.equal(run('state.xp'), 35);
  assert.equal(run('state.completed.length'), 0);
  assert.equal(run('isMastered(46)'), false);
  assert.equal(run('currentLevelIndex()'), 0);
  assert.equal(run('activeLevel = levels[45]; nextOpenStage()'), 'theory');
  assert.equal(run('state.mapAccess = false; isUnlocked(46)'), false);
});

test('old numbering is archived without erasing identity, XP or map access', () => {
  const run = application({
    assessmentVersion:3, name:'Pilot', difficulty:'hard', mapAccess:true, xp:230, completed:[1,2],
    progress:{1:{theory:true, training:true, practiceMastery:true, mastery:true}},
    challengeSteps:{1:{practice:2,duel:4}}, duelAttempts:{2:{variant:1}}, sound:false
  });
  assert.equal(run('state.assessmentVersion'), 4);
  assert.equal(run('state.name'), 'Pilot');
  assert.equal(run('state.difficulty'), 'hard');
  assert.equal(run('state.xp'), 230);
  assert.equal(run('state.sound'), false);
  assert.equal(run('state.mapAccess'), true);
  assert.equal(run('state.legacyRoute.completed.join()'), '1,2');
  assert.equal(run('state.legacyRoute.progress[1].mastery'), true);
  assert.equal(run('state.legacyRoute.challengeSteps[1].duel'), 4);
  assert.equal(run('state.legacyRoute.duelAttempts[2].variant'), 1);
  assert.equal(run('state.completed.length'), 0);
  assert.equal(run('Object.keys(state.progress).length + Object.keys(state.challengeSteps).length + Object.keys(state.duelAttempts).length'), 0);
  assert.equal(run('state.mapAccess = false; isUnlocked(2)'), false);
});

test('current progress and stage locks survive reloads and rewards are earned once', () => {
  const run = application({
    assessmentVersion:4, name:'Pilot', difficulty:'standard', xp:65,
    progress:{1:{theory:true,training:true,practice:true,practiceMastery:true}},
    challengeSteps:{1:{practice:5,duel:2}}, duelAttempts:{1:{variant:2}}
  });
  assert.equal(run('state.challengeSteps[1].duel'), 2);
  assert.equal(run('state.duelAttempts[1].variant'), 2);
  assert.equal(run('isUnlocked(2)'), false);
  assert.equal(run('activeLevel = levels[0]; nextOpenStage()'), 'duel');
  assert.equal(run("markStageComplete(state, 1, 'duel')"), true);
  assert.equal(run('isUnlocked(2)'), true);
  assert.equal(run('isUnlocked(3)'), false);
  assert.equal(run("markStageComplete(state, 1, 'duel')"), false);
  assert.equal(run('state.xp'), 115);
  assert.equal(run('currentLevelIndex()'), 1);
});
