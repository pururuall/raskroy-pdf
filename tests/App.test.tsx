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

  it('loads multiple PDFs into tabs, survives one bad file, expands page breakdown, and scales consumption', async () => {
    const mockParse = vi.mocked(pdfParser.parsePdfBuffer);
    mockParse
      .mockRejectedValueOnce(new Error('Файл «broken.pdf» повреждён'))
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
                machineMode: 'laser',
                cropOrientation: 'vertical',
                sheetConsumptionPerUnit: 1,
                consumption: 8,
              },
              {
                pageNumber: 2,
                fileName: '217 HA 2och Gv07.pdf',
                rawJob: '217 HA 2och Gv07-JOB020217',
                jobName: '217 HA 2och Gv07',
                sheetSize: '1250 x 2800 x 0.7',
                quantity: 4,
                cnc: '217 Gv07 01',
                machineMode: 'laser',
                cropOrientation: 'vertical',
                sheetConsumptionPerUnit: 1,
                consumption: 4,
              },
            ],
            rows: [
              {
                id: 'r1',
                sheetSize: '1250 x 2800 x 0.7',
                quantity: 12,
                consumption: 12,
                pages: [
                  {
                    pageNumber: 1,
                    fileName: '217 HA 2och Gv07.pdf',
                    rawJob: '217 HA 2och Gv07-JOB020217',
                    jobName: '217 HA 2och Gv07',
                    sheetSize: '1250 x 2800 x 0.7',
                    quantity: 8,
                    cnc: '217 Gv07 04',
                    machineMode: 'laser',
                    cropOrientation: 'vertical',
                    sheetConsumptionPerUnit: 1,
                    consumption: 8,
                  },
                  {
                    pageNumber: 2,
                    fileName: '217 HA 2och Gv07.pdf',
                    rawJob: '217 HA 2och Gv07-JOB020217',
                    jobName: '217 HA 2och Gv07',
                    sheetSize: '1250 x 2800 x 0.7',
                    quantity: 4,
                    cnc: '217 Gv07 01',
                    machineMode: 'laser',
                    cropOrientation: 'vertical',
                    sheetConsumptionPerUnit: 1,
                    consumption: 4,
                  },
                ],
              },
            ],
          },
        ],
      });

    render(<App />);

    const input = screen.getByTestId('welcome-pdf-input') as HTMLInputElement;
    const fBad = new File([new Uint8Array([0])], 'broken.pdf', { type: 'application/pdf' });
    const f1 = new File([new Uint8Array([1, 2, 3])], '217 HA 2och Gv07.pdf', {
      type: 'application/pdf',
    });
    Object.defineProperty(fBad, 'arrayBuffer', { value: async () => new ArrayBuffer(1) });
    Object.defineProperty(f1, 'arrayBuffer', { value: async () => new ArrayBuffer(3) });

    fireEvent.change(input, { target: { files: [fBad, f1] } });

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: '217 HA 2och Gv07' })).toBeInTheDocument();
    });
    expect(screen.getByText(/broken\.pdf.*повреждён/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /2 стр\./i }));
    expect(screen.getByText(/CNC: 217 Gv07 04/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Лазер • Верт\. подрезка/i)).toHaveLength(2);

    const qtyInput = screen.getByLabelText('Количество строка 1') as HTMLInputElement;
    fireEvent.change(qtyInput, { target: { value: '15' } });
    expect(screen.getByText('15 шт.')).toBeInTheDocument();
    expect(screen.getByLabelText('Расход строка 1')).toHaveValue('15');
  });

  it('switches consumption mode on demo tabs and preserves manual consumption edits', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: /Попробовать на демо-примере/i }));
    expect(screen.getByRole('heading', { name: 'Заказ 101 — Оцинковка 0.7' })).toBeInTheDocument();

    // Switch to tab 2 (horizontal laser crop, 23% geometry ratio, qty 4 -> 0.8 in Round, 1.2 in Ceiling)
    fireEvent.click(screen.getByText('Заказ 102 — Сталь 10 мм'));
    const consInput = screen.getByLabelText('Расход строка 1') as HTMLInputElement;
    expect(consInput).toHaveValue('0.8');

    const modeSelect = screen.getByLabelText('Метод расчёта расхода') as HTMLSelectElement;
    fireEvent.change(modeSelect, { target: { value: 'crop_geometry_ceiling' } });
    expect(consInput).toHaveValue('1.2');

    // Manual edit persists across mode switches
    fireEvent.change(consInput, { target: { value: '0,7' } });
    fireEvent.blur(consInput);
    expect(consInput).toHaveValue('0.7');

    fireEvent.change(modeSelect, { target: { value: 'crop_geometry_round' } });
    expect(consInput).toHaveValue('0.7');
  });
});
