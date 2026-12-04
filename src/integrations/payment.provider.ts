import { CreatePaymentInput } from "../payments/payment.schema";

export type CreatePixRequest = CreatePaymentInput & { outTradeNo: string };

export interface CreatedPix {
	outTradeNo: string;
	tradeNo: string;
	providerStatus: string;
	pixCode: string | null;
	paymentUrl: string | null;
}

export interface QueriedPayment {
	outTradeNo: string;
	tradeNo: string;
	providerStatus: string;
	amountCents: number;
	currency: string;
	pixCode?: string;
	paymentUrl?: string;
}


export interface PaymentProvider {
	queryPayment(outTradeNo: string): Promise<QueriedPayment>;
	createPix(input: CreatePixRequest): Promise<CreatedPix>;
}

