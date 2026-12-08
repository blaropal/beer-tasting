import { eq } from 'drizzle-orm';
import ExcelJS from 'exceljs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CreateRoomInput } from '@beer/shared';
import { rooms } from '../db/schema.ts';
import { createTestApp, type TestApp } from '../test/helpers.ts';
import { createRoom } from '../test/sockets.ts';
import { manualBeer, playTasting } from '../test/tasting.ts';

let t: TestApp;
beforeEach(async () => {
  t = await createTestApp();
});
afterEach(async () => {
  await t.close();
});

const input: CreateRoomInput = {
  name: 'Jólabjór Þorláksmessa',
  password: 'skal26',
  orderMode: 'MANUAL',
  criteria: [
    { name: 'Bragð', weight: 60 },
    { name: 'Ilmur', weight: 40 },
  ],
  beers: [
    manualBeer('Lava', { brewery: 'Ölvisholt', style: 'Stout', abv: 9.4 }),
    {
      ...manualBeer('Úlfur', { brewery: 'Borg', style: 'IPA', abv: 5.9, volumeMl: 330 }),
      source: 'VINBUDIN',
      externalId: '28304',
    },
  ],
};

const download = (code: string, token?: string, lang = 'en') =>
  t.app.inject({
    method: 'GET',
    url: `/api/rooms/${code}/export.xlsx?lang=${lang}`,
    ...(token && { headers: { authorization: `Bearer ${token}` } }),
  });

async function open(body: Buffer) {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(body as unknown as ArrayBuffer);
  return workbook;
}

const values = (ws: ExcelJS.Worksheet) =>
  ws
    .getSheetValues()
    .filter(Boolean)
    .map((row) => (row as unknown[]).slice(1));

describe('GET /api/rooms/:code/export.xlsx', () => {
  it('exports ranking, every sheet with its comment, and a matrix', async () => {
    // Lava: Anna 8, Siggi [9, 6] → 7.8; Úlfur: Anna 6, Siggi skipped.
    const played = await playTasting(
      t,
      input,
      ['Anna', 'Siggi'],
      [
        [8, [9, 6]],
        [6, null],
      ],
      {
        comments: true,
      },
    );
    const res = await download(played.code, played.hostToken);
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('spreadsheetml');
    expect(res.headers['content-disposition']).toMatch(
      /^attachment; filename="jolabjor-thorlaksmessa-\d{4}-\d{2}-\d{2}\.xlsx"$/,
    );
    const workbook = await open(res.rawPayload);

    expect(workbook.worksheets.map((ws) => ws.name)).toEqual([
      'Summary',
      'Ranking',
      'Scores',
      'Matrix',
      'Awards',
    ]);

    const summary = values(workbook.getWorksheet('Summary')!);
    expect(summary[0]).toEqual(['Tasting', 'Jólabjór Þorláksmessa']);
    expect(summary[2]![1]).toBeInstanceOf(Date);
    expect(summary).toContainEqual(['Tasters', 2]);
    expect(summary).toContainEqual(['Bragð', 60]);

    const ranking = workbook.getWorksheet('Ranking')!;
    expect(values(ranking)).toEqual([
      [
        'Rank',
        'Beer',
        'Producer',
        'Style',
        'ABV %',
        'Volume ml',
        'Country',
        'Vínbúðin no.',
        'Beer score',
        'Bragð',
        'Ilmur',
        'Scores',
      ],
      [1, 'Lava', 'Ölvisholt', 'Stout', 9.4, undefined, undefined, undefined, 7.9, 8.5, 7, 2],
      [2, 'Úlfur', 'Borg', 'IPA', 5.9, 330, undefined, '28304', 6, 6, 6, 1],
    ]);
    expect(ranking.getCell('I2').numFmt).toBe('0.00');
    expect(ranking.views[0]).toMatchObject({ state: 'frozen', ySplit: 1 });

    expect(values(workbook.getWorksheet('Scores')!)).toEqual([
      ['Beer', 'Taster', 'Bragð', 'Ilmur', 'Weighted total', 'Comment'],
      ['Lava', 'Anna', 8, 8, 8, 'Comment by Anna'],
      ['Lava', 'Siggi', 9, 6, 7.8, 'Comment by Siggi'],
      ['Úlfur', 'Anna', 6, 6, 6, 'Comment by Anna'],
    ]);
    expect(values(workbook.getWorksheet('Matrix')!)).toEqual([
      ['Beer', 'Anna', 'Siggi', 'Beer score'],
      ['Lava', 8, 7.8, 7.9],
      ['Úlfur', 6, undefined, 6],
    ]);
  });

  it('never exports private notes from rooms before shared comments', async () => {
    const played = await playTasting(t, input, ['Anna'], [[8], [6]], { comments: true });
    t.db.update(rooms).set({ sharedComments: false }).where(eq(rooms.code, played.code)).run();
    const workbook = await open((await download(played.code, played.hostToken)).rawPayload);
    expect(values(workbook.getWorksheet('Scores')!)[0]).toEqual([
      'Beer',
      'Taster',
      'Bragð',
      'Ilmur',
      'Weighted total',
    ]);
    expect(JSON.stringify(workbook.worksheets.map(values))).not.toContain('Comment by');
  });

  it('uses Icelandic labels by default', async () => {
    const played = await playTasting(t, input, ['Anna'], [[8], [6]]);
    const workbook = await open((await download(played.code, played.hostToken, 'xx')).rawPayload);
    expect(workbook.worksheets.map((ws) => ws.name)).toEqual([
      'Yfirlit',
      'Röðun',
      'Einkunnir',
      'Tafla',
      'Verðlaun',
    ]);
  });

  it('lists every award that qualified', async () => {
    const three = { ...input, beers: [...input.beers, manualBeer('Gull', { style: 'Lager' })] };
    const played = await playTasting(
      t,
      three,
      ['Anna', 'Bjarni', 'Cecilía'],
      [
        [9, 5, 7],
        [9, 4, 6],
        [10, 5, 7],
      ],
    );
    const workbook = await open((await download(played.code, played.hostToken)).rawPayload);
    const rows = values(workbook.getWorksheet('Awards')!);
    expect(rows[0]).toEqual([
      'Award',
      'Style',
      'Winner',
      'Beer',
      'Figure',
      'Others’ average',
      'Meaning of the figure',
    ]);
    expect(rows[1]).toEqual([
      'Most generous',
      undefined,
      'Anna',
      undefined,
      expect.closeTo(11 / 3, 6), // 9 − 6, 9 − 5, 10 − 6
      undefined,
      'Average difference from the others',
    ]);
    expect(rows.map((r) => r[0])).toContain('Toughest critic');
  });

  it('is for the host of a finished tasting only', async () => {
    const played = await playTasting(t, input, ['Anna'], [[8], [6]]);
    expect((await download(played.code)).statusCode).toBe(401);
    expect((await download(played.code, 'nope')).statusCode).toBe(401);

    const unfinished = await createRoom(t, input);
    const res = await download(unfinished.code, unfinished.hostToken);
    expect(res.statusCode).toBe(409);
  });
});
