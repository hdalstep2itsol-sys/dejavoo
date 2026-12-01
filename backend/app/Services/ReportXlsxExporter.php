<?php

namespace App\Services;

use OpenSpout\Common\Entity\Row;
use OpenSpout\Common\Entity\Style\Style;
use OpenSpout\Writer\XLSX\Entity\SheetView;
use OpenSpout\Writer\XLSX\Writer;
use RuntimeException;
use Throwable;

class ReportXlsxExporter
{
    /**
     * @param  list<string>  $headers
     * @param  iterable<list<string>>  $rows
     * @param  list<string>  $context
     */
    public function write(string $title, array $headers, iterable $rows, array $context = []): string
    {
        $path = tempnam(sys_get_temp_dir(), 'springback-report-');
        if ($path === false) {
            throw new RuntimeException('Unable to create the report file.');
        }

        $writer = new Writer;
        try {
            $writer->openToFile($path);
            $sheet = $writer->getCurrentSheet();
            $sheet->setName(mb_substr($title, 0, 31));
            $sheet->setColumnWidthForRange(23, 1, count($headers));
            $sheet->setSheetView((new SheetView)->setFreezeRow(count($context) + 3));
            $titleStyle = (new Style)->setFontBold()->setFontSize(15)->setFontColor('192D25');
            $headerStyle = (new Style)->setFontBold()->setFontColor('FFFFFF')->setBackgroundColor('356B45');
            $writer->addRow(Row::fromValues([$title], $titleStyle));
            foreach ($context as $line) {
                $writer->addRow(Row::fromValues([$this->safe($line)]));
            }
            $writer->addRow(Row::fromValues($headers, $headerStyle));
            foreach ($rows as $row) {
                $writer->addRow(Row::fromValues(array_map($this->safe(...), $row)));
            }
            $writer->close();

            return $path;
        } catch (Throwable $exception) {
            $writer->close();
            @unlink($path);
            throw $exception;
        }
    }

    public function safe(string $value): string
    {
        if (preg_match('/\A-?\d+(?:\.\d+)?\z/D', $value)) {
            return $value;
        }

        return preg_match('/\A\s*[=+@\-\t\r]/u', $value) ? "'".$value : $value;
    }
}
