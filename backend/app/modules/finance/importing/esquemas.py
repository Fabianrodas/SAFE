"""Contracts for previewing and saving imported statements."""

from datetime import date
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, StrictBool, StrictStr, model_validator

Clave = Annotated[StrictStr, Field(min_length=1, max_length=240)]


class OpcionesImportacion(BaseModel):
    model_config = ConfigDict(extra="forbid")

    acumulado: StrictBool = False
    periodo: date | None = None
    decimal: Literal[".", ","] | None = None
    asignaciones: dict[Clave, StrictStr] = Field(default_factory=dict, max_length=1000)


class CuentaImportada(BaseModel):
    clave: str
    codigo: str
    nombre: str
    estado_financiero: Literal["BALANCE", "RESULTADOS"] | None
    concepto: str | None
    origen: Literal["MEMORIA", "CODIGO", "NOMBRE", "SECCION"] | None
    sugerencia: str | None
    valor: str


class MesImportado(BaseModel):
    periodo: date
    cerrado: bool
    registro: Literal["NINGUNO", "BORRADOR", "VIGENTE"]
    valores: dict[str, str]
    # What SAFE already keeps for the month; the file only replaces what it brings.
    valores_guardados: dict[str, str]
    utilidad_leida: str | None
    utilidad_archivo: str | None
    meses_previos_faltantes: list[date]


class VistaPreviaImportacion(BaseModel):
    preguntas: list[Literal["PERIODO", "DECIMAL"]]
    parece_acumulado: bool
    tiene_balance: bool
    tiene_resultados: bool
    inventarios_en_otros: bool
    # Concepts this company must complete to close a month.
    rubros: list[str]
    advertencias: list[str]
    cuentas: list[CuentaImportada]
    meses: list[MesImportado]


class MesPorGuardar(BaseModel):
    model_config = ConfigDict(extra="forbid")

    periodo: date
    valores: dict[StrictStr, StrictStr] = Field(min_length=1, max_length=100)


class AsignacionRecordada(BaseModel):
    model_config = ConfigDict(extra="forbid")

    clave: Clave
    nombre: StrictStr = Field(max_length=300)
    concepto: StrictStr = Field(max_length=40)


class GuardarImportacion(BaseModel):
    model_config = ConfigDict(extra="forbid")

    meses: list[MesPorGuardar] = Field(min_length=1, max_length=24)
    confirmar: list[date] = Field(default_factory=list, max_length=24)
    asignaciones: list[AsignacionRecordada] = Field(default_factory=list, max_length=1000)

    @model_validator(mode="after")
    def meses_unicos_y_confirmables(self) -> "GuardarImportacion":
        periodos = [mes.periodo for mes in self.meses]
        if len(periodos) != len(set(periodos)):
            raise ValueError("No repitas meses en la misma carga.")
        if not set(self.confirmar) <= set(periodos):
            raise ValueError("Solo puedes confirmar meses incluidos en la carga.")
        return self


class ImportacionGuardada(BaseModel):
    borradores: list[date]
    confirmados: list[date]
