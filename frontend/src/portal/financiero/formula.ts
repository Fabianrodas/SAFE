export type FormulaErrorCode =
  | 'INVALID_FORMULA'
  | 'FORMULA_TOO_LONG'
  | 'FORMULA_TOO_COMPLEX'
  | 'UNKNOWN_VARIABLE'
  | 'INVALID_VARIABLE_VALUE'
  | 'DIVISION_BY_ZERO'
  | 'FORMULA_RESULT_NOT_FINITE'

export class FormulaError extends Error {
  constructor(readonly code: FormulaErrorCode, message: string) {
    super(message)
    this.name = 'FormulaError'
  }
}

export type FormulaNode =
  | { type: 'number'; value: number }
  | { type: 'variable'; name: string }
  | { type: 'unary'; operator: '+' | '-'; operand: FormulaNode }
  | { type: 'binary'; operator: '+' | '-' | '*' | '/'; left: FormulaNode; right: FormulaNode }

type Token =
  | { type: 'number'; value: number }
  | { type: 'identifier'; value: string }
  | { type: 'operator'; value: '+' | '-' | '*' | '/' | '(' | ')' }
  | { type: 'eof' }

const MAX_FORMULA_LENGTH = 512
const MAX_TOKENS = 256
const MAX_NESTING = 32

function invalidFormula(): FormulaError {
  return new FormulaError('INVALID_FORMULA', 'La fórmula contiene sintaxis no permitida.')
}

function tokenize(source: string): Token[] {
  if (!source.trim()) throw invalidFormula()
  if (source.length > MAX_FORMULA_LENGTH) {
    throw new FormulaError('FORMULA_TOO_LONG', 'La fórmula supera la longitud permitida.')
  }

  const tokens: Token[] = []
  let index = 0
  while (index < source.length) {
    const character = source[index]
    if (/\s/.test(character)) {
      index += 1
      continue
    }

    const rest = source.slice(index)
    const numberMatch = rest.match(/^(?:\d+(?:\.\d*)?|\.\d+)/)
    if (numberMatch) {
      const value = Number(numberMatch[0])
      if (!Number.isFinite(value)) throw invalidFormula()
      tokens.push({ type: 'number', value })
      index += numberMatch[0].length
    } else {
      const identifierMatch = rest.match(/^[A-Z][A-Z0-9_]*/)
      if (identifierMatch) {
        tokens.push({ type: 'identifier', value: identifierMatch[0] })
        index += identifierMatch[0].length
      } else if ('+-*/()'.includes(character)) {
        tokens.push({ type: 'operator', value: character as Token extends { type: 'operator'; value: infer T } ? T : never })
        index += 1
      } else {
        throw invalidFormula()
      }
    }

    if (tokens.length > MAX_TOKENS) {
      throw new FormulaError('FORMULA_TOO_COMPLEX', 'La fórmula supera el límite de operaciones permitido.')
    }
  }
  tokens.push({ type: 'eof' })
  return tokens
}

class FormulaParser {
  private index = 0
  private nesting = 0

  constructor(private readonly tokens: Token[]) {}

  parse(): FormulaNode {
    const node = this.parseExpression()
    if (this.current().type !== 'eof') throw invalidFormula()
    return node
  }

  private current(): Token {
    return this.tokens[this.index]
  }

  private consume(): Token {
    const token = this.current()
    this.index += 1
    return token
  }

  private parseExpression(): FormulaNode {
    let node = this.parseTerm()
    while (true) {
      const current = this.current()
      if (current.type !== 'operator' || (current.value !== '+' && current.value !== '-')) break
      const operator = this.consume() as Extract<Token, { type: 'operator' }>
      const right = this.parseTerm()
      node = { type: 'binary', operator: operator.value as '+' | '-', left: node, right }
    }
    return node
  }

  private parseTerm(): FormulaNode {
    let node = this.parseUnary()
    while (true) {
      const current = this.current()
      if (current.type !== 'operator' || (current.value !== '*' && current.value !== '/')) break
      const operator = this.consume() as Extract<Token, { type: 'operator' }>
      const right = this.parseUnary()
      node = { type: 'binary', operator: operator.value as '*' | '/', left: node, right }
    }
    return node
  }

  private parseUnary(): FormulaNode {
    const token = this.current()
    if (token.type === 'operator' && (token.value === '+' || token.value === '-')) {
      this.consume()
      return { type: 'unary', operator: token.value, operand: this.parseUnary() }
    }
    return this.parsePrimary()
  }

  private parsePrimary(): FormulaNode {
    const token = this.consume()
    if (token.type === 'number') return { type: 'number', value: token.value }
    if (token.type === 'identifier') return { type: 'variable', name: token.value }
    if (token.type === 'operator' && token.value === '(') {
      this.nesting += 1
      if (this.nesting > MAX_NESTING) {
        throw new FormulaError('FORMULA_TOO_COMPLEX', 'La fórmula supera la profundidad permitida.')
      }
      const node = this.parseExpression()
      const closing = this.consume()
      this.nesting -= 1
      if (closing.type !== 'operator' || closing.value !== ')') throw invalidFormula()
      return node
    }
    throw invalidFormula()
  }
}

export function parseFormula(source: string): FormulaNode {
  if (typeof source !== 'string') throw invalidFormula()
  return new FormulaParser(tokenize(source)).parse()
}

export function evaluateFormula(
  source: string,
  variables: Readonly<Record<string, number>>,
): number {
  const ast = parseFormula(source)
  const evaluate = (node: FormulaNode): number => {
    if (node.type === 'number') return node.value
    if (node.type === 'variable') {
      if (!Object.prototype.hasOwnProperty.call(variables, node.name)) {
        throw new FormulaError('UNKNOWN_VARIABLE', `La variable ${node.name} no está disponible.`)
      }
      const value = variables[node.name]
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        throw new FormulaError('INVALID_VARIABLE_VALUE', `La variable ${node.name} no tiene un valor válido.`)
      }
      return value
    }
    if (node.type === 'unary') {
      const operand = evaluate(node.operand)
      return node.operator === '-' ? -operand : operand
    }
    const left = evaluate(node.left)
    const right = evaluate(node.right)
    if (node.operator === '/') {
      if (right === 0) {
        throw new FormulaError('DIVISION_BY_ZERO', 'La fórmula no se puede interpretar porque divide para cero.')
      }
      return left / right
    }
    if (node.operator === '*') return left * right
    if (node.operator === '+') return left + right
    return left - right
  }

  const result = evaluate(ast)
  if (!Number.isFinite(result)) {
    throw new FormulaError('FORMULA_RESULT_NOT_FINITE', 'La fórmula produjo un resultado no finito.')
  }
  return result
}
