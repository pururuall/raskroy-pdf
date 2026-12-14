import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../src/App';
import * as pdfParser from '../src/lib/pdfParser';

vi.mock('../src/lib/pdfParser', async () => {
  const actual = await vi.importActual<typeof import('../src/lib/pdfParser')>(
    '../src/lib/pdfParser',
  );
  return {
    ...actual,
    parsePdfBuffer: vi.fn(),
  };
});

describe('App UI', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.dataset.theme = 'light';
    vi.clearAllMocks();
  });

  it('renders welcome screen and switches theme cleanly', () => {
    render(<App />);

    expect(screen.getByRole('heading', { name: 'Раскрой PDF' })).toBeInTheDocument();
    expect(
      screen.getByText('Перетащите PDF-файлы сюда или нажмите для выбора'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: /Оформление/i })[0]);
    expect(
      screen.getByText('Оформление интерфейса (стиль «Раскрой Про»)'),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByText('Тёмная графитовая'));
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem('raskroy_pdf_theme')).toBe('dark');
  });

  it('loads multiple PDFs into tabs, updates inline quantity totals, and expands page breakdown', async () => {
    const mockParse = vi.mocked(pdfParser.parsePdfBuffer);
    mockParse
      .mockResolvedValueOnce({
        warnings: [],
        tabs: [
          {
            title: '217 HA 2och Gv07',
            rawJob: '217 HA 2och Gv07-JOB020217',
            sourceFiles: ['217 HA 2och Gv07.pdf'],
            material: 'Laser',
            machine: 'Soitaab / Plasma Expert',
            pages: [
              {
                pageNumber: 1,
                fileName: '217 HA 2och Gv07.pdf',
                rawJob: '217 HA 2och Gv07-JOB020217',
                jobName: '217 HA 2och Gv07',
                sheetSize: '1250 x 2800 x 0.7',
                quantity: 8,
                cnc: '217 Gv07 04',
              },
              {
                pageNumber: 2,
                fileName: '217 HA 2och Gv07.pdf',
                rawJob: '217 HA 2och Gv07-JOB020217',
                jobName: '217 HA 2och Gv07',
                sheetSize: '1250 x 2800 x 0.7',
                quantity: 4,
                cnc: '217 Gv07 01',
              },
            ],
            rows: [
              {
                id: 'r1',
                sheetSize: '1250 x 2800 x 0.7',
                quantity: 12,
                pages: [
                  {
                    pageNumber: 1,
                    fileName: '217 HA 2och Gv07.pdf',
                    rawJob: '217 HA 2och Gv07-JOB020217',
                    jobName: '217 HA 2och Gv07',
                    sheetSize: '1250 x 2800 x 0.7',
                    quantity: 8,
                    cnc: '217 Gv07 04',
                  },
                  {
                    pageNumber: 2,
                    fileName: '217 HA 2och Gv07.pdf',
                    rawJob: '217 HA 2och Gv07-JOB020217',
                    jobName: '217 HA 2och Gv07',
                    sheetSize: '1250 x 2800 x 0.7',
                    quantity: 4,
                    cnc: '217 Gv07 01',
                  },
                ],
              },
            ],
          },
        ],
      })
      .mockResolvedValueOnce({
        warnings: [],
        tabs: [
          {
            title: '222 HA 2och FE10 laser',
            rawJob: '222 HA 2och FE10 laser-JOB020222',
            sourceFiles: ['222 HA 2och FE10 laser.pdf'],
            material: 'Laser',
            machine: 'Soitaab / Plasma Expert',
            pages: [
              {
                pageNumber: 1,
                fileName: '222 HA 2och FE10 laser.pdf',
                rawJob: '222 HA 2och FE10 laser-JOB020222',
                jobName: '222 HA 2och FE10 laser',
                sheetSize: '1500 x 3000 x 10',
                quantity: 1,
                cnc: '222 FE10',
              },
            ],
            rows: [
              {
                id: 'r2',
                sheetSize: '1500 x 3000 x 10',
                quantity: 1,
                pages: [
                  {
                    pageNumber: 1,
                    fileName: '222 HA 2och FE10 laser.pdf',
                    rawJob: '222 HA 2och FE10 laser-JOB020222',
                    jobName: '222 HA 2och FE10 laser',
                    sheetSize: '1500 x 3000 x 10',
                    quantity: 1,
                    cnc: '222 FE10',
                  },
                ],
              },
            ],
          },
        ],
      });

    render(<App />);

    const input = screen.getByTestId('welcome-pdf-input') as HTMLInputElement;
    const f1 = new File([new Uint8Array([1, 2, 3])], '217 HA 2och Gv07.pdf', {
      type: 'application/pdf',
    });
    const f2 = new File([new Uint8Array([4, 5, 6])], '222 HA 2och FE10 laser.pdf', {
      type: 'application/pdf',
    });
    Object.defineProperty(f1, 'arrayBuffer', { value: async () => new ArrayBuffer(3) });
    Object.defineProperty(f2, 'arrayBuffer', { value: async () => new ArrayBuffer(3) });

    fireEvent.change(input, { target: { files: [f1, f2] } });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: '217 HA 2och Gv07' })).toBeInTheDocument();
    });

    // Expand source page breakdown
    fireEvent.click(screen.getByRole('button', { name: /2 стр\./i }));
    expect(screen.getByText(/CNC: 217 Gv07 04/i)).toBeInTheDocument();
    expect(screen.getByText(/CNC: 217 Gv07 01/i)).toBeInTheDocument();

    // Edit quantity inline and verify total updates
    const qtyInput = screen.getByLabelText('Количество строка 1') as HTMLInputElement;
    fireEvent.change(qtyInput, { target: { value: '15' } });
    expect(screen.getByText('15 шт.')).toBeInTheDocument();

    // Switch to second tab
    fireEvent.click(screen.getByText('222 HA 2och FE10 laser'));
    expect(
      screen.getByRole('heading', { name: '222 HA 2och FE10 laser' }),
    ).toBeInTheDocument();
    expect(screen.getByDisplayValue('1500 x 3000 x 10')).toBeInTheDocument();
  });

  it('loads built-in demo tabs when clicking demo button', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Попробовать на демо-примере/i }));
    expect(screen.getByRole('heading', { name: 'Заказ 101 — Оцинковка 0.7' })).toBeInTheDocument();
    expect(screen.getByDisplayValue('1250 x 2800 x 0.7')).toBeInTheDocument();
    expect(screen.getByText('Заказ 102 — Сталь 10 мм')).toBeInTheDocument();
  });
});
