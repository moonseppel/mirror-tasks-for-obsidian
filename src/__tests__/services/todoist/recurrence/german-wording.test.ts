import { recurrenceOf } from '../../../../services/todoist/todoist-recurrence';

function read(string: string, lang = 'de'): ReturnType<typeof recurrenceOf> {
  return recurrenceOf({ date: '2027-01-04', string, lang, isRecurring: true });
}

describe('reading a recurrence rule entered in German', () => {
  it.each([
    ['jeden Tag', 'every day'],
    ['täglich', 'every day'],
    ['alle 3 Tage', 'every 3 days'],
    ['alle drei Tage', 'every 3 days'],
    ['jeden zweiten Tag', 'every 2 days'],
    ['jeden andere Tag', 'every 2 days'],
    ['jeden Werktag', 'every weekday'],
    ['jede Woche', 'every week'],
    ['wöchentlich', 'every week'],
    ['alle zwei Wochen', 'every 2 weeks'],
    ['jede 2. Woche', 'every 2 weeks'],
    ['jeden Montag', 'every week on Monday'],
    ['jeden Mo, Fr', 'every week on Monday, Friday'],
    ['jeden Mo, Di und Fr', 'every week on Monday, Tuesday, Friday'],
    ['jeden Sonnabend', 'every week on Saturday'],
    ['alle 2 Wochen Montag', 'every 2 weeks on Monday'],
    ['jeden Monat', 'every month'],
    ['monatlich', 'every month'],
    ['alle 2 Monate', 'every 2 months'],
    ['alles 2 Monate', 'every 2 months'],
    ['jedes Quartal', 'every 3 months'],
    ['jedes 3 Monate', 'every 3 months'],
    ['vierteljährlich', 'every 3 months'],
    ['jeden 27.', 'every month on the 27th'],
    ['jeden 2., 15., 27.', 'every month on the 2nd, 15th and 27th'],
    ['jeden 1. Tag', 'every month on the 1st'],
    ['jeden letzten Tag', 'every month on the last'],
    ['jeden 1., letzten Tag', 'every month on the 1st and last'],
    ['jeden 1. Freitag', 'every month on the 1st Friday'],
    ['jeden 2. Freitag', 'every month on the 2nd Friday'],
    ['jeden ersten Freitag', 'every month on the 1st Friday'],
    ['jeden letzten Freitag', 'every month on the last Friday'],
    ['jedes Jahr', 'every year'],
    ['jährlich', 'every year'],
    ['alle 2 Jahre', 'every 2 years'],
    ['jeden 15. Januar', 'every January on the 15th'],
    ['jedes Wochenende', 'every week on Saturday'],
    ['jeden 3. März', 'every March on the 3rd'],
    ['jeden 3. Mrz', 'every March on the 3rd'],
    ['jeden 3. Sept', 'every September on the 3rd'],
    ['jeden 24. Dez', 'every December on the 24th'],
  ])('takes "%s" for "%s"', (german, tasks) => {
    expect(read(german)).toEqual({ recurrence: tasks });
  });

  it.each(['jeden zweiten Freitag', 'jeden nächsten Freitag'])(
    'takes "%s" for every other Friday, not for the second one of a month',
    (german) => {
      expect(read(german)).toEqual({ recurrence: 'every 2 weeks on Friday' });
    },
  );

  it.each([
    ['alle! 2 Monate', 'every 2 months when done'],
    ['jeden! Montag', 'every week on Monday when done'],
    ['jede! Woche', 'every week when done'],
  ])('counts "%s" from the day it is completed', (german, tasks) => {
    expect(read(german)).toEqual({ recurrence: tasks });
  });

  it.each(['um 9 Uhr', 'um 9', '9 Uhr', 'um 20:30', '20:30', 'um 9:30 Uhr'])('leaves out the time "%s"', (time) => {
    expect(read(`jeden Montag ${time}`)).toEqual({ recurrence: 'every week on Monday' });
  });

  it.each([
    'jeden Tag ab 1. August',
    'jeden Tag bis 2027-01-05',
    'jeden Tag für 3 Wochen',
    'alle 6 Stunden',
    'alle 3 Werktage',
    'jeden letzten Werktag',
    'alle 2 Wochen Montag, Donnerstag',
    'jeden 5. Freitag',
    'jeden 29. Februar',
    'jeden 45.',
    'jeden',
    'every day',
    '',
  ])('cannot read "%s"', (german) => {
    expect(read(german)).toEqual({ unsupportedRecurrence: german });
  });

  it('cannot read a rule in any other language', () => {
    expect(read('chaque jour', 'fr')).toEqual({ unsupportedRecurrence: 'chaque jour' });
  });
});
