declare module 'bcryptjs' {
  export interface Bcrypt {
    hash(password: string, saltRounds: number): Promise<string>;
    compare(password: string, hash: string): Promise<boolean>;
    genSalt(saltRounds?: number): Promise<string>;
    hashSync(password: string, saltRounds: number): string;
    compareSync(password: string, hash: string): boolean;
    genSaltSync(saltRounds?: number): string;
  }

  const bcrypt: Bcrypt;
  export default bcrypt;

  export function hash(password: string, saltRounds: number): Promise<string>;
  export function compare(password: string, hash: string): Promise<boolean>;
  export function genSalt(saltRounds?: number): Promise<string>;
  export function hashSync(password: string, saltRounds: number): string;
  export function compareSync(password: string, hash: string): boolean;
  export function genSaltSync(saltRounds?: number): string;
}