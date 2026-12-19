import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { DbService } from '../db/db.service.js';

interface Row {
  code: string; name: string; display_code: string; decimals: number;
  network_code: string; network_name: string; confirmations: number;
  min_deposit: string; min_withdrawal: string; max_withdrawal: string; withdrawal_fee: string;
}

@ApiTags('wallet')
@Controller('v1/currencies')
export class CurrenciesController {
  constructor(private readonly db: DbService) {}

  @Get()
  @ApiOkResponse({ description: 'Enabled sandbox currencies with their networks, limits and fees, in smallest units.' })
  async list() {
    const rows = await this.db.query<Row>(`
      SELECT c.code, c.name, c.display_code, c.decimals, n.code AS network_code, n.name AS network_name, n.confirmations,
             cn.min_deposit::text, cn.min_withdrawal::text, cn.max_withdrawal::text, cn.withdrawal_fee::text
        FROM currency c
        JOIN currency_network cn ON cn.currency_code = c.code AND cn.enabled
        JOIN network n ON n.code = cn.network_code
       WHERE c.enabled
       ORDER BY c.code, n.code`);
    const byCode = new Map<string, { code: string; name: string; displayCode: string; decimals: number; networks: unknown[] }>();
    for (const r of rows) {
      const cur = byCode.get(r.code) ?? { code: r.code, name: r.name, displayCode: r.display_code, decimals: r.decimals, networks: [] };
      cur.networks.push({
        code: r.network_code, name: r.network_name, confirmations: r.confirmations,
        minDeposit: r.min_deposit, minWithdrawal: r.min_withdrawal, maxWithdrawal: r.max_withdrawal, withdrawalFee: r.withdrawal_fee,
      });
      byCode.set(r.code, cur);
    }
    return { currencies: [...byCode.values()] };
  }
}
