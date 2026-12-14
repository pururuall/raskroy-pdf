import type { JobTab } from '../types';

export function createDemoTabs(): JobTab[] {
  const tab1Pages = [
    {
      pageNumber: 1,
      fileName: '101_gv07.pdf',
      rawJob: 'Заказ 101 — Оцинковка 0.7-JOB001042',
      jobName: 'Заказ 101 — Оцинковка 0.7',
      sheetSize: '1250 x 2800 x 0.7',
      quantity: 8,
      cnc: '101-01',
      reference: '1DH',
      material: 'Оцинковка 0.7',
      machine: 'Lantek / Fiber Laser',
      date: '14.12.2026',
    },
    {
      pageNumber: 2,
      fileName: '101_gv07.pdf',
      rawJob: 'Заказ 101 — Оцинковка 0.7-JOB001042',
      jobName: 'Заказ 101 — Оцинковка 0.7',
      sheetSize: '1250 x 2800 x 0.7',
      quantity: 4,
      cnc: '101-02',
      reference: '1DH',
      material: 'Оцинковка 0.7',
      machine: 'Lantek / Fiber Laser',
      date: '14.12.2026',
    },
    {
      pageNumber: 3,
      fileName: '101_gv07.pdf',
      rawJob: 'Заказ 101 — Оцинковка 0.7-JOB001042',
      jobName: 'Заказ 101 — Оцинковка 0.7',
      sheetSize: '1250 x 2100 x 0.7',
      quantity: 2,
      cnc: '101-03',
      reference: '15O',
      material: 'Оцинковка 0.7',
      machine: 'Lantek / Fiber Laser',
      date: '14.12.2026',
    },
    {
      pageNumber: 4,
      fileName: '101_gv07.pdf',
      rawJob: 'Заказ 101 — Оцинковка 0.7-JOB001042',
      jobName: 'Заказ 101 — Оцинковка 0.7',
      sheetSize: '1250 x 2100 x 0.7',
      quantity: 1,
      cnc: '101-04',
      reference: '15O',
      material: 'Оцинковка 0.7',
      machine: 'Lantek / Fiber Laser',
      date: '14.12.2026',
    },
  ];

  const tab2Pages = [
    {
      pageNumber: 1,
      fileName: '102_fe10.pdf',
      rawJob: 'Заказ 102 — Сталь 10 мм-JOB001045',
      jobName: 'Заказ 102 — Сталь 10 мм',
      sheetSize: '1500 x 3000 x 10',
      quantity: 4,
      cnc: '102-01',
      reference: '0TK',
      material: 'Сталь 10 мм',
      machine: 'Lantek / Fiber Laser',
      date: '14.12.2026',
    },
  ];

  return [
    {
      id: 'demo-tab-1',
      title: 'Заказ 101 — Оцинковка 0.7',
      rawJob: 'Заказ 101 — Оцинковка 0.7-JOB001042',
      sourceFiles: ['101_gv07.pdf'],
      material: 'Оцинковка 0.7',
      machine: 'Lantek / Fiber Laser',
      date: '14.12.2026',
      pages: tab1Pages,
      rows: [
        {
          id: 'demo-row-1',
          sheetSize: '1250 x 2800 x 0.7',
          quantity: 12,
          pages: tab1Pages.slice(0, 2),
        },
        {
          id: 'demo-row-2',
          sheetSize: '1250 x 2100 x 0.7',
          quantity: 3,
          pages: tab1Pages.slice(2, 4),
        },
      ],
    },
    {
      id: 'demo-tab-2',
      title: 'Заказ 102 — Сталь 10 мм',
      rawJob: 'Заказ 102 — Сталь 10 мм-JOB001045',
      sourceFiles: ['102_fe10.pdf'],
      material: 'Сталь 10 мм',
      machine: 'Lantek / Fiber Laser',
      date: '14.12.2026',
      pages: tab2Pages,
      rows: [
        {
          id: 'demo-row-3',
          sheetSize: '1500 x 3000 x 10',
          quantity: 4,
          pages: tab2Pages,
        },
      ],
    },
  ];
}
