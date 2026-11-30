export class InstallmentError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 400, code = "INVALID_AGREEMENT") {
    super(message);
    this.name = "InstallmentError";
    this.status = status;
    this.code = code;
  }
}
