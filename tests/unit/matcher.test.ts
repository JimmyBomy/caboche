import { describe, expect, it } from 'vitest';
import {
  distance,
  matchAnswer,
  rememberAnswers,
  revealedAnswer,
  mentionsAnswer,
  normalize,
  safeToShow,
  tolerance,
} from '../../server/game/matcher.js';

const zidane = { answers: ['Zinédine Zidane'], lastNameOk: true };
const australie = { answers: ['Australie'], reject: ['Autriche'] };

describe('normalize', () => {
  it.each([
    ['Élément', 'element'],
    ['  La   Tour   Eiffel ', 'tour eiffel'],
    ["L'Arc de triomphe", 'arc de triomphe'],
    ['The Beatles', 'beatles'],
    ['Fast & Furious', 'fast et furious'],
    ['Louis XIV', 'louis 14'],
    ['louis quatorze', 'louis 14'],
    ['Henri IV', 'henri 4'],
    ['dix-huit', '18'],
    ['Saint-Exupéry', 'saint exupery'],
    ['Œuf', 'oeuf'],
    ['Pac-Man !', 'pac man'],
    ['le', 'le'],
    ['civil', 'civil'],
  ])('%s → %s', (raw, expected) => {
    expect(normalize(raw)).toBe(expected);
  });
});

describe('distance', () => {
  it.each([
    ['chat', 'chat', 0],
    ['chat', 'chats', 1],
    ['chat', 'caht', 1],
    ['canberra', 'canbera', 1],
    ['abc', 'xyz', 3],
    ['', 'abc', 3],
  ])('%s / %s = %i', (a, b, d) => {
    expect(distance(a, b)).toBe(d);
  });
});

describe('tolerance', () => {
  it.each([
    ['oui', 0],
    ['lune', 1],
    ['canberra', 2],
    ['1789', 0],
    ['louis 14', 0],
  ])('%s → %i', (word, tol) => {
    expect(tolerance(word)).toBe(tol);
  });
});

describe('matchAnswer', () => {
  it.each([
    ['Zidane', zidane, 'correct'],
    ['zinedine zidan', zidane, 'close'],
    ['Zinédine Zidane', zidane, 'correct'],
    ['ZIDANE', zidane, 'correct'],
    ['Zidone', zidane, 'close'],
    ['Zinedine', zidane, 'wrong'],
    ['Autriche', australie, 'wrong'],
    ['Australie', australie, 'correct'],
    ['Austalie', australie, 'close'],
    ['autrichie', australie, 'wrong'],
    ['1789', { answers: ['1789'] }, 'correct'],
    ['1788', { answers: ['1789'] }, 'wrong'],
    ['Louis 14', { answers: ['Louis XIV'] }, 'correct'],
    ['Louis XV', { answers: ['Louis XIV'], reject: ['Louis XV'] }, 'wrong'],
    ['la tour eiffel', { answers: ['Tour Eiffel'] }, 'correct'],
    ['toureiffel', { answers: ['Tour Eiffel'] }, 'correct'],
    ['Mars', { answers: ['Mars'] }, 'correct'],
    ['Ouf', { answers: ['Oui'] }, 'close'],
    ['Non', { answers: ['Oui'] }, 'wrong'],
    ['huit', { answers: ['8'] }, 'correct'],
    ['8', { answers: ['huit'] }, 'correct'],
    ['Canbera', { answers: ['Canberra'], reject: ['Sydney'] }, 'close'],
    ['Sydney', { answers: ['Canberra'], reject: ['Sydney'] }, 'wrong'],
    ['', { answers: ['Canberra'] }, 'wrong'],
    ['!!!', { answers: ['Canberra'] }, 'wrong'],
    ['Picaso', { answers: ['Pablo Picasso'], lastNameOk: true }, 'close'],
    ['Pablo', { answers: ['Pablo Picasso'], lastNameOk: true }, 'wrong'],
    ['Monet', { answers: ['Claude Monet'], reject: ['Manet'], lastNameOk: true }, 'correct'],
    ['Manet', { answers: ['Claude Monet'], reject: ['Manet'], lastNameOk: true }, 'wrong'],
    ['de gaulle', { answers: ['Charles de Gaulle'], lastNameOk: true }, 'correct'],
    ['Pikachou', { answers: ['Pikachu'] }, 'close'],
  ])('« %s » → %s', (guess, q, expected) => {
    expect(matchAnswer(guess, q)).toBe(expected);
  });

  it('réponse exacte exigée : une faute donne « Presque ! », jamais un point', () => {
    expect(matchAnswer('Lunne', { answers: ['Lune'] })).toBe('close');
    expect(matchAnswer('Luxxe', { answers: ['Lune'] })).toBe('close');
    expect(matchAnswer('Kanbarrra', { answers: ['Canberra'] })).toBe('close');
  });

  it("« triathlon » n'est pas « biathlon »", () => {
    const biathlon = { answers: ['Biathlon'] };
    expect(matchAnswer('Biatlon', biathlon)).toBe('close');
    expect(matchAnswer('triathlon', biathlon)).not.toBe('correct');
    expect(matchAnswer('Kanbera', { answers: ['Canberra'] })).toBe('close');
  });

  it("une saisie qui est la réponse d'une autre question n'est jamais « Presque ! »", () => {
    rememberAnswers([{ answers: ['Pluton'] }, { answers: ['Basketball'] }, { answers: ['Bleu'] }]);
    expect(matchAnswer('Pluton', { answers: ['Platon'] })).toBe('wrong');
    expect(matchAnswer('Plton', { answers: ['Platon'] })).toBe('close');
    expect(matchAnswer('basketball', { answers: ['Baseball'] })).toBe('wrong');
    // Un pluriel n'est pas un autre mot.
    expect(matchAnswer('Bleu', { answers: ['Les Bleus'] })).toBe('correct');
  });

  it('pluriels et accords sont acceptés, pas les fautes', () => {
    expect(matchAnswer('pyramide', { answers: ['Les pyramides'] })).toBe('correct');
    expect(matchAnswer('Pyramides', { answers: ['Pyramide'] })).toBe('correct');
    expect(matchAnswer('chevaux', { answers: ['Cheval'] })).toBe('correct');
    expect(matchAnswer('cheval', { answers: ['Chevaux'] })).toBe('correct');
    expect(matchAnswer('bleues', { answers: ['Bleu'] })).toBe('correct');
    expect(matchAnswer('chauves souris', { answers: ['Chauve-souris'] })).toBe('correct');
    expect(matchAnswer('aurores boreales', { answers: ['Aurore boréale'] })).toBe('correct');
    // Oublier un e n'est pas un accord : c'est une faute.
    expect(matchAnswer('Zidan', { answers: ['Zidane'] })).toBe('close');
    expect(matchAnswer('pyramid', { answers: ['Pyramide'] })).toBe('close');
  });

  it('un s, un x ou un e qui change le mot reste faux', () => {
    expect(matchAnswer('Reine', { answers: ['Rein'] })).not.toBe('correct');
    expect(matchAnswer('reines', { answers: ['Rein'] })).not.toBe('correct');
    expect(matchAnswer('Rein', { answers: ['Reine'] })).not.toBe('correct');
    expect(matchAnswer('France', { answers: ['Franc'] })).not.toBe('correct');
    expect(matchAnswer('Grece', { answers: ['Grec'] })).not.toBe('correct');
    expect(matchAnswer('Amazone', { answers: ['Amazon'] })).not.toBe('correct');
    expect(matchAnswer('Marx', { answers: ['Mars'] })).not.toBe('correct');
    expect(matchAnswer('Mars', { answers: ['Marx'] })).not.toBe('correct');
    expect(matchAnswer('Mais', { answers: ['Mai'] })).not.toBe('correct');
    expect(matchAnswer('Maree', { answers: ['Mare'] })).not.toBe('correct');
    expect(matchAnswer('Rennes', { answers: ['Renne'] })).not.toBe('correct');
    expect(matchAnswer('Athenes', { answers: ['Athéna', 'Athene'] })).not.toBe('correct');
  });
});

describe('réponses visibles et chat', () => {
  const paris = { answers: ['Paris'] };

  it('repère la réponse au milieu d’une phrase', () => {
    expect(mentionsAnswer('trop facile, c’est Paris !', paris)).toBe(true);
    expect(mentionsAnswer('c’est pari', paris)).toBe(true);
    expect(mentionsAnswer('Zidane évidemment', zidane)).toBe(true);
    expect(mentionsAnswer('aucune idée, on passe', paris)).toBe(false);
    expect(mentionsAnswer('', paris)).toBe(false);
  });

  it('ne montre aux autres que les réponses éloignées de la bonne', () => {
    expect(safeToShow('Lyon', paris)).toBe(true);
    expect(safeToShow('Marseille', paris)).toBe(true);
    expect(safeToShow('Pariss', paris)).toBe(false);
    expect(safeToShow('Parsi', paris)).toBe(false);
    expect(safeToShow('Paros', paris)).toBe(false);
    expect(safeToShow('Paris Texas', paris)).toBe(false);
    expect(safeToShow('Japon', australie)).toBe(true);
  });
});

describe('réponse montrée à la révélation', () => {
  it('montre la première réponse pour une question à réponse unique', () => {
    expect(revealedAnswer({ prompt: 'Capitale du Canada ?', answers: ['Ottawa', 'Otawa'] })).toBe(
      'Ottawa',
    );
  });

  it('montre toutes les bonnes réponses quand on en demande une parmi plusieurs', () => {
    expect(
      revealedAnswer({
        prompt: 'Quels pays co-organisent la Coupe du monde 2026 ? Donne l’un des deux.',
        answers: ['Canada', 'Mexique'],
      }),
    ).toBe('Canada ou Mexique');
    expect(
      revealedAnswer({
        prompt: "Quels amis ont fondé Apple ? Donne l'un des deux.",
        answers: ['Steve Jobs', 'Steve Wozniak', 'Jobs', 'Wozniak'],
      }),
    ).toBe('Steve Jobs ou Steve Wozniak');
    expect(
      revealedAnswer({
        prompt: "Les neveux de Donald ? Donne l'un des trois.",
        answers: ['Riri', 'Fifi', 'Loulou'],
      }),
    ).toBe('Riri, Fifi ou Loulou');
  });
});
