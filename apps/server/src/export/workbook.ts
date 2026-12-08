import type { STYLE_FAMILIES } from '@beer/shared';
import { type AwardKind, type Locale } from '@beer/shared';
import type { RoomRow } from '../db/schema.ts';
import { normalizeSearch } from '../catalog/catalog.ts';
import { listParticipants } from '../domain/participants.ts';
import { loadCriteria, loadLineup, type Reader } from '../domain/queries.ts';
import { computeResults } from '../domain/results.ts';

/** Sheet names and column headings, per UI language (DESIGN.md §3.4). */
const LABELS = {
  en: {
    summary: 'Summary',
    ranking: 'Ranking',
    scores: 'Scores',
    matrix: 'Matrix',
    tasting: 'Tasting',
    roomCode: 'Room code',
    started: 'Started',
    finished: 'Finished',
    tasters: 'Tasters',
    beersTasted: 'Beers tasted',
    criteria: 'Criteria',
    weight: 'Weight %',
    rank: 'Rank',
    beer: 'Beer',
    producer: 'Producer',
    style: 'Style',
    abv: 'ABV %',
    volume: 'Volume ml',
    country: 'Country',
    productNo: 'Vínbúðin no.',
    score: 'Beer score',
    scoreCount: 'Scores',
    taster: 'Taster',
    total: 'Weighted total',
    comment: 'Comment',
    awards: 'Awards',
    award: 'Award',
    winner: 'Winner',
    figure: 'Figure',
    othersAverage: 'Others’ average',
    note: 'Meaning of the figure',
  },
  is: {
    summary: 'Yfirlit',
    ranking: 'Röðun',
    scores: 'Einkunnir',
    matrix: 'Tafla',
    tasting: 'Smökkun',
    roomCode: 'Herbergiskóði',
    started: 'Hófst',
    finished: 'Lauk',
    tasters: 'Smakkarar',
    beersTasted: 'Bjórar smakkaðir',
    criteria: 'Matsþættir',
    weight: 'Vægi %',
    rank: 'Sæti',
    beer: 'Bjór',
    producer: 'Framleiðandi',
    style: 'Stíll',
    abv: 'Áfengi %',
    volume: 'Magn ml',
    country: 'Land',
    productNo: 'Vörunúmer Vínbúðar',
    score: 'Einkunn bjórs',
    scoreCount: 'Fjöldi einkunna',
    taster: 'Smakkari',
    total: 'Vegin heild',
    comment: 'Umsögn',
    awards: 'Verðlaun',
    award: 'Verðlaun',
    winner: 'Hlýtur',
    figure: 'Tala',
    othersAverage: 'Meðaltal hinna',
    note: 'Hvað talan þýðir',
  },
} satisfies Record<Locale, Record<string, string>>;

/** Award names and what their number means (DESIGN.md §5.4), per language. */
const AWARD_LABELS: Record<Locale, Record<AwardKind, [title: string, figure: string]>> = {
  en: {
    MOST_GENEROUS: ['Most generous', 'Average difference from the others'],
    TOUGHEST_CRITIC: ['Toughest critic', 'Average difference from the others'],
    STYLE_FAN: ['Biggest fan', 'Average difference from the others on this style'],
    CONTRARIAN: ['The contrarian', 'Average distance from the others'],
    IN_TUNE: ['In tune with the group', 'Average distance from the others'],
    FULL_RANGE: ['Uses the whole scale', 'Standard deviation of own scores'],
    FENCE_SITTER: ['Fence sitter', 'Standard deviation of own scores'],
    TASTE_TWINS: ['Taste twins', 'Average distance between the two'],
    POLAR_OPPOSITES: ['Polar opposites', 'Average distance between the two'],
    LONE_CHAMPION: ['Lone champion', 'Their score; the others’ average beside it'],
    LIKES_IT_STRONG: ['Likes it strong', 'Correlation between score and ABV'],
    LIKES_IT_LIGHT: ['Likes it light', 'Correlation between score and ABV'],
    QUICK_DRAW: ['Quickest verdict', 'Median seconds to submit'],
    MOST_DIVISIVE_BEER: ['Most divisive beer', 'Standard deviation of scores'],
    CONSENSUS_BEER: ['Everyone agreed on', 'Standard deviation of scores'],
  },
  is: {
    MOST_GENEROUS: ['Örlátasti smakkarinn', 'Meðalmunur miðað við hina'],
    TOUGHEST_CRITIC: ['Harðasti gagnrýnandinn', 'Meðalmunur miðað við hina'],
    STYLE_FAN: ['Mesti aðdáandinn', 'Meðalmunur miðað við hina í þessum stíl'],
    CONTRARIAN: ['Á móti straumnum', 'Meðalfjarlægð frá hinum'],
    IN_TUNE: ['Í takt við hópinn', 'Meðalfjarlægð frá hinum'],
    FULL_RANGE: ['Notar allan skalann', 'Staðalfrávik eigin einkunna'],
    FENCE_SITTER: ['Situr á girðingunni', 'Staðalfrávik eigin einkunna'],
    TASTE_TWINS: ['Bragðtvíburar', 'Meðalfjarlægð milli þeirra'],
    POLAR_OPPOSITES: ['Algjörar andstæður', 'Meðalfjarlægð milli þeirra'],
    LONE_CHAMPION: ['Eini aðdáandinn', 'Einkunn smakkarans; meðaltal hinna við hliðina'],
    LIKES_IT_STRONG: ['Vill hafa hann sterkan', 'Fylgni einkunnar og áfengismagns'],
    LIKES_IT_LIGHT: ['Vill hafa hann léttan', 'Fylgni einkunnar og áfengismagns'],
    QUICK_DRAW: ['Snöggasti dómurinn', 'Miðgildi sekúndna að skila'],
    MOST_DIVISIVE_BEER: ['Umdeildasti bjórinn', 'Staðalfrávik einkunna'],
    CONSENSUS_BEER: ['Allir sammála um', 'Staðalfrávik einkunna'],
  },
};

const STYLE_NAMES: Record<Locale, Record<(typeof STYLE_FAMILIES)[number], string>> = {
  en: {
    IPA: 'IPA',
    STOUT_PORTER: 'Stout & porter',
    SOUR: 'Sour',
    WHEAT: 'Wheat beer',
    BELGIAN: 'Belgian',
    DARK_LAGER: 'Dark lager',
    LAGER: 'Lager',
  },
  is: {
    IPA: 'IPA',
    STOUT_PORTER: 'Stout og porter',
    SOUR: 'Súrbjór',
    WHEAT: 'Hveitibjór',
    BELGIAN: 'Belgískur bjór',
    DARK_LAGER: 'Dökkur lager',
    LAGER: 'Lager',
  },
};

type Cell = string | number | Date | null;

/** One worksheet as plain rows; kept separate from exceljs so it is easy to test. */
export type SheetData = {
  name: string;
  header: string[];
  rows: Cell[][];
  /** 0-based columns shown with two decimals. */
  decimals: number[];
  /** Summary-style sheets have no header row to freeze or filter. */
  plain?: boolean;
};

const date = (iso: string | null) => (iso ? new Date(iso) : null);

/**
 * The export's content (DESIGN.md §3.4): summary, ranking, every sheet, and a
 * beers × tasters matrix. Notes are private to each taster and never included.
 */
export function exportSheets(db: Reader, room: RoomRow, locale: Locale): SheetData[] {
  const l = LABELS[locale];
  const criteria = loadCriteria(db, room.id);
  const lineup = loadLineup(db, room);
  const participants = listParticipants(db, room.id);
  const { ranking, sheets, awards } = computeResults(db, room);
  const beerById = new Map(lineup.map((b) => [b.id, b]));
  const nameOf = new Map(participants.map((p) => [p.id, p.displayName]));
  // Tasters who scored anything, in join order.
  const scored = new Set(sheets.flatMap((b) => b.sheets.map((s) => s.participantId)));
  const tasters = participants.filter((p) => scored.has(p.id));
  const criterionCols = criteria.map((c) => c.name);

  const summary: SheetData = {
    name: l.summary,
    header: [],
    plain: true,
    decimals: [],
    rows: [
      [l.tasting, room.name],
      [l.roomCode, room.code],
      [l.started, date(room.startedAt)],
      [l.finished, date(room.finishedAt)],
      [l.tasters, tasters.length],
      [l.beersTasted, ranking.length],
      [],
      [l.criteria, l.weight],
      ...criteria.map((c) => [c.name, c.weight]),
    ],
  };

  const rankingSheet: SheetData = {
    name: l.ranking,
    header: [
      l.rank,
      l.beer,
      l.producer,
      l.style,
      l.abv,
      l.volume,
      l.country,
      l.productNo,
      l.score,
      ...criterionCols,
      l.scoreCount,
    ],
    decimals: [8, ...criteria.map((_, i) => 9 + i)],
    rows: ranking.map((entry) => {
      const beer = beerById.get(entry.beerId);
      return [
        entry.rank,
        entry.name,
        entry.brewery,
        beer?.style ?? null,
        beer?.abv ?? null,
        beer?.volumeMl ?? null,
        beer?.country ?? null,
        beer?.source === 'VINBUDIN' ? beer.externalId : null,
        entry.score,
        ...criteria.map((c) => entry.criterionAverages[c.id] ?? null),
        entry.sheetCount,
      ];
    }),
  };

  // Tasting order for the per-sheet views.
  const tasted = lineup.filter((b) => sheets.some((s) => s.beerId === b.id));
  const sheetsOf = (beerId: string) => sheets.find((s) => s.beerId === beerId)?.sheets ?? [];

  const scoresSheet: SheetData = {
    name: l.scores,
    // Shared comments only; private notes (older rooms) are never exported.
    header: [
      l.beer,
      l.taster,
      ...criterionCols,
      l.total,
      ...(room.sharedComments ? [l.comment] : []),
    ],
    decimals: [2 + criteria.length],
    rows: tasted.flatMap((beer) =>
      sheetsOf(beer.id).map((s) => [
        beer.name,
        nameOf.get(s.participantId) ?? '',
        ...criteria.map((c) => s.scores[c.id] ?? null),
        s.total,
        ...(room.sharedComments ? [s.comment] : []),
      ]),
    ),
  };

  const matrix: SheetData = {
    name: l.matrix,
    header: [l.beer, ...tasters.map((p) => p.displayName), l.score],
    decimals: [...tasters.map((_, i) => 1 + i), 1 + tasters.length],
    rows: tasted.map((beer) => {
      const byTaster = new Map(sheetsOf(beer.id).map((s) => [s.participantId, s.total]));
      return [
        beer.name,
        ...tasters.map((p) => byTaster.get(p.id) ?? null),
        ranking.find((r) => r.beerId === beer.id)?.score ?? null,
      ];
    }),
  };

  // Every award that qualified, not just the dashboard's pick.
  const awardsSheet: SheetData = {
    name: l.awards,
    header: [l.award, l.style, l.winner, l.beer, l.figure, l.othersAverage, l.note],
    decimals: [4, 5],
    rows: awards.map((award) => {
      const [title, figure] = AWARD_LABELS[locale][award.kind];
      const style =
        award.style && award.style in STYLE_NAMES[locale]
          ? STYLE_NAMES[locale][award.style as keyof (typeof STYLE_NAMES)['en']]
          : award.style;
      return [
        title,
        style,
        award.tasters.map((t) => t.name).join(' & ') || null,
        award.beer?.name ?? null,
        award.value,
        award.detail,
        figure,
      ];
    }),
  };

  return [summary, rankingSheet, scoresSheet, matrix, awardsSheet];
}

/** File name: the room name in plain ASCII, plus the finish date. */
export function exportFileName(room: RoomRow): string {
  const slug =
    normalizeSearch(room.name)
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || room.code.toLowerCase();
  const day = (room.finishedAt ?? room.createdAt).slice(0, 10);
  return `${slug}-${day}.xlsx`;
}

/** Writes the sheets as an .xlsx file. exceljs is loaded on first use. */
export async function buildWorkbook(sheets: SheetData[]): Promise<Buffer> {
  const { default: ExcelJS } = await import('exceljs');
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Beer Tasting';
  for (const sheet of sheets) {
    const ws = workbook.addWorksheet(sheet.name.slice(0, 31));
    if (!sheet.plain) {
      ws.addRow(sheet.header).font = { bold: true };
      ws.views = [{ state: 'frozen', ySplit: 1 }];
    }
    for (const row of sheet.rows) ws.addRow(row);
    if (!sheet.plain && sheet.rows.length > 0) {
      ws.autoFilter = {
        from: { row: 1, column: 1 },
        to: { row: 1 + sheet.rows.length, column: sheet.header.length },
      };
    }
    for (const index of sheet.decimals) ws.getColumn(index + 1).numFmt = '0.00';
    ws.eachRow((row) =>
      row.eachCell((cell) => {
        if (cell.value instanceof Date) cell.numFmt = 'yyyy-mm-dd hh:mm';
      }),
    );
    // Rough auto-width: the longest value in each column, within limits.
    const widths: number[] = [];
    const measure = (values: Cell[]) =>
      values.forEach((v, i) => {
        const length = v instanceof Date ? 16 : typeof v === 'number' ? 6 : (v ?? '').length;
        widths[i] = Math.max(widths[i] ?? 8, Math.min(length + 2, 48));
      });
    measure(sheet.header);
    sheet.rows.forEach(measure);
    widths.forEach((w, i) => (ws.getColumn(i + 1).width = w));
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
