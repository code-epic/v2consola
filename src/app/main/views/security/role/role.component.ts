import { Component, OnInit, ViewChild, ViewEncapsulation, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormControl, FormsModule, ReactiveFormsModule } from '@angular/forms';
import { NgbModal, NgbActiveModal, NgbModalConfig, NgbModule } from '@ng-bootstrap/ng-bootstrap';
import { AccionMenu, AddModulo, AddSubMenu, AgregarAccion, ApiService, DefinirMenu, IAPICore } from '@services/apicore/api.service';
import { IRol } from '@services/seguridad/rol.service';
import { UtilService } from '@services/util/util.service';
import { ColumnMode, DatatableComponent, SelectionType, NgxDatatableModule } from '@swimlane/ngx-datatable';
import { environment } from 'environments/environment';
import JSONFormatter from 'json-formatter-js';

import { NgSelectModule } from '@ng-select/ng-select';
import { ContentHeaderComponent } from 'app/layout/components/content-header/content-header.component';
import { CoreDirectivesModule } from '@core/directives/directives';
import { CorePipesModule } from '@core/pipes/pipes.module';
import { SandraSkeletonComponent } from 'app/shared/components/sandra-skeleton/sandra-skeleton.component';



@Component({
    selector: 'app-role',
    templateUrl: './role.component.html',
    styleUrls: ['./role.component.scss'],
    encapsulation: ViewEncapsulation.None,
    providers: [NgbModalConfig, NgbModal],
    standalone: true,
    imports: [
    CommonModule,
    FormsModule,
    ReactiveFormsModule,
    NgbModule,
    NgxDatatableModule,
    NgSelectModule,
    ContentHeaderComponent,
    CoreDirectivesModule,
    CorePipesModule,
    SandraSkeletonComponent
]
})



export class RoleComponent implements OnInit {
  @ViewChild(DatatableComponent) table: DatatableComponent;

  public contentHeader: object;

  public xAPI: IAPICore = {
    funcion: '',
    parametros: '',
    valores: {},
  }






  public titleModal: string = ''
  public titleBtnModal: string = ''

  public basicSelectedOption: number = 10;
  public page: number = 1;

  public searchAccion = ''
  public searchSubMenu = ''



  public rowData = []
  private _isLoading = signal<boolean>(false);
  get isLoading() { return this._isLoading(); }
  public lstRoles = []
  public tempRoles = []
  public temprowData = []
  public countSubMenu

  public rowDataAcc = []
  public lista = []
  public cantidadRol = 0

  public estatus = undefined

  basicSelectedOptionCtrl = new FormControl(10)
  aplicacionCtrl = new FormControl('')
  xaplicacionCtrl = new FormControl({value: '', disabled: true})
  rolNombreCtrl = new FormControl('')
  rolDescripcionCtrl = new FormControl('')
  xmoduloCtrl = new FormControl('')
  menuCtrl = new FormControl('')
  xaccionCtrl = new FormControl('')

  public aplicacion: any
  public xaplicacion = ''
  public xmodulo
  public menu

  public modulo: string = ''
  public moduloid: string = ''
  public menuid: string = ''
  public accionid

  public Rol: IRol = {
    nombre: '',
    descripcion: '',
    estatus: 1
  }

  public btnMenu = false

  public xnombre = ''
  public xdescripcion = ''
  public registrar = 'Registrar nuevo rol'


  public lstAplicaciones = []
  public dataModulo = []
  public showDiv: boolean = false
  public datamenu = []
  public xaccion = ""


  @ViewChild('tableRowDetails') tableRowDetails: any;
  public ColumnMode = ColumnMode;
  public chkBoxSelected = [];

  active: any = 1

  public blApp: boolean = true
  public bmenus: boolean = false
  public acciones: boolean = false

  public consola = {
    "app": "App.Consola",
    "estatus": "1",
    "idrol": "0",
    "llave": "551582bbd1370fffe7c7198a854490e9.sse",
    "observacion": "Sistema - Panel",
    "rol": "Sistema"
  }


  constructor(
    private apiService: ApiService,
    private utilservice: UtilService,
    private modalService: NgbModal,
  ) { }




  ngOnInit(): void {
    this.contentHeader = {
      headerTitle: "Seguridad",
      actionButton: true,
      breadcrumb: {
        type: "",
        links: [
          {
            name: "Principal",
            isLink: true,
            link: "/home",
          },
          {
            name: "Seguridad",
            isLink: false,
          },
          {
            name: "Definir Rol",
            isLink: false,
          },
        ],
      },
    };

    this.rolNombreCtrl.valueChanges.subscribe(val =>
      this.Rol.nombre = val as string
    )
    this.rolDescripcionCtrl.valueChanges.subscribe(val =>
      this.Rol.descripcion = val as string
    )
    this.aplicacionCtrl.valueChanges.subscribe(val => {
      this.aplicacion = val
      this.selModulo(val)
    })

    this.CargarListaAplicaciones()
    this.listarRoles()

  }

  async CargarListaAplicaciones() {
    this.xAPI = {} as IAPICore
    this.xAPI.funcion = environment.functions.LISTAR_APLICACIONES;
    this.xAPI.parametros = ''
    await this.apiService.Ejecutar(this.xAPI).subscribe(
      (data) => {
        this.lstAplicaciones = data.Cuerpo.map(e => {
          e.id = e.identificador
          e.name = e.nombre + ' : ' + e.VERSION
          return e
        });
      },
      (error) => {
        console.log(error)
      }
    )
  }

  selTab(e) {
    // console.log(e) 
    if (this.active == 2) {
      this.blApp = true
      this.rowData = []
      this.rolDescripcionCtrl.setValue('')
      this.rolNombreCtrl.setValue('')
    } else {
      this.registrar = "Registrar nuevo rol"
    }
  }

  selModulo(event: any): void {
    // console.log(event)
    this.xAPI = {} as IAPICore
    this.xAPI.funcion = environment.functions.LISTAR_MODULOS;
    this.xAPI.parametros = event;
    this.xAPI.valores = ''
    this.dataModulo = [];
    this.apiService.Ejecutar(this.xAPI).subscribe(
      (data) => {
        this.dataModulo = data.Cuerpo.map(e => {
          e.name = e.nomb
          return e
        });
      },
      (error) => {
        console.log(error)
      }
    )
  }

  consultarMenu(acc: string) {
    this.xAPI = {} as IAPICore
    this.xAPI.funcion = environment.functions.LISTAR_MENUS
    this.xAPI.parametros = acc
    this.datamenu = []
    this.apiService.Ejecutar(this.xAPI).subscribe(
      (data) => {
        this.datamenu = data.Cuerpo.map(e => {
          e.name = e.nomb
          return e
        });
      },
      (error) => {
        console.log(error)
      }
    )
  }


  selectEventModulo(item) {

    this.consultarMenu(this.xmodulo[0].split('|')[0])

  }


  addMenuList() {

    if (this.menu.length > 0) {
      let idmodulo = this.xmodulo[0].split('|')[0]
      let descripcion_modulo = this.xmodulo[0].split('|')[1]
      this.menu.forEach(e => {

        let i = 0
        let eliminar = 0
        let id = e.split('|')[0]

        this.datamenu.forEach(x => {

          if (parseInt(x.id) == id) {
            let dt = {
              "idmod": idmodulo,
              "modulo": descripcion_modulo,
              "idmenu": x.id,
              "menu": x.nomb,
              "accid": '',
              "accion": ''
            };
            this.lista.push(dt)
            this.rowData = this.lista
            this.temprowData = this.rowData
            eliminar = i
          }
          i++

        })

        this.datamenu.splice(eliminar, 1)

      })
    }


  }



  async listarAcciones() {
    this.rowDataAcc = []
    this.xAPI = {} as IAPICore
    this.xAPI.funcion = "OMenuAccion"
    this.xAPI.parametros = this.menu[0].split('|')[0]
    this.xAPI.valores = ''
    await this.apiService.Ejecutar(this.xAPI).subscribe(
      (data) => {
        console.log(data)
        if (data.Cuerpo.length > 0) {
          this.rowDataAcc = data.Cuerpo;
        } else {
          let e = {
            "idmod": this.xmodulo[0].split('|')[0],
            "modulo": this.xmodulo[0].split('|')[1],
            "idmenu": this.menu[0].split('|')[0],
            "menu": this.menu[0].split('|')[1],
            "accid": '',
            "accion": ''
          };
          this.lista.push(e);
          this.rowData = this.lista;
          this.temprowData = this.rowData;


        }

      },
      (error) => {
        console.log(error)
      }
    )

  }

  public selectedStatusFilter: string = 'all'; // 'all' | 'activos' | 'inactivos'
  searchValueCtrl = new FormControl('');

  get totalRoles(): number {
    return this.tempRoles ? this.tempRoles.length : 0;
  }

  get totalActivos(): number {
    return this.tempRoles ? this.tempRoles.filter(r => r.estatus == 1 || r.estatus === true || r.estatus === '1').length : 0;
  }

  get totalInactivos(): number {
    return this.tempRoles ? this.tempRoles.filter(r => r.estatus == 0 || r.estatus === false || r.estatus === '0').length : 0;
  }

  setStatusFilter(filter: string) {
    this.selectedStatusFilter = filter;
    this.applyCombinedFilters();
  }

  clearSearch() {
    this.searchValueCtrl.setValue('');
    this.applyCombinedFilters();
  }

  verTodos() {
    this.searchValueCtrl.setValue('');
    this.selectedStatusFilter = 'all';
    this.applyCombinedFilters();
  }

  recargar() {
    this.listarRoles();
  }

  applyCombinedFilters() {
    const val = (this.searchValueCtrl.value || '').toLowerCase().trim();
    const statusFilter = this.selectedStatusFilter;

    const filtered = (this.tempRoles || []).filter(d => {
      // 1. Search filter
      if (val) {
        const rol = (d.rol || '').toLowerCase();
        const observacion = (d.observacion || '').toLowerCase();
        const app = (d.app || '').toLowerCase();
        const matchesSearch =
          rol.indexOf(val) !== -1 ||
          observacion.indexOf(val) !== -1 ||
          app.indexOf(val) !== -1;
        if (!matchesSearch) return false;
      }

      // 2. Status filter
      if (statusFilter === 'activos') {
        const isActive = d.estatus == 1 || d.estatus === true || d.estatus === '1';
        if (!isActive) return false;
      } else if (statusFilter === 'inactivos') {
        const isInactive = d.estatus == 0 || d.estatus === false || d.estatus === '0';
        if (!isInactive) return false;
      }

      return true;
    });

    this.lstRoles = filtered;
    this.page = 1;
    if (this.table) {
      this.table.offset = 0;
    }
  }

  listarRoles() {
    this.xAPI = {} as IAPICore
    this.xAPI.funcion = environment.functions.CONSULTAR_SCHEMA_APP
    this.xAPI.parametros = ''
    this.xAPI.valores = ''
    this.lstRoles = []
    this._isLoading.set(true);
    this.apiService.Ejecutar(this.xAPI).subscribe(
      (data) => {
        let lst = []
        // lst.push(this.consola)
        data.map(e => {
          let rol = {
            ...e,
            'app': e.id,
            'rol': e.Rol.descripcion,
            'observacion': e.nombre,
            'estatus': 1
          }


          lst.push(rol)
        });

        this.lstRoles = lst
        this.tempRoles = lst
        this.applyCombinedFilters();
        this._isLoading.set(false);
      },
      (error) => {
        console.log(error)
        this._isLoading.set(false);
      }
    )
  }

  filterUpdate(event) {
    this.applyCombinedFilters();
  }

  LimpiarMenu() {
    this.estatus = undefined
  }

  async addElement(item: any) {
    let e = {
      "idmod": this.xmodulo[0].split('|')[0],
      "modulo": this.xmodulo[0].split('|')[1],
      "idmenu": this.menu[0].split('|')[0],
      "menu": this.menu[0].split('|')[1],
      "accid": this.xaccion[0].split('|')[0],
      "accion": this.xaccion[0].split('|')[1]
    };
    this.lista.push(e);
    this.rowData = this.lista;
    this.temprowData = this.rowData;

    let valor = item[0].split("|")[0];

    this.rowDataAcc = this.rowDataAcc.filter((element) => {
      return element.accid !== valor;
    });

  }


  guardarRol() {


    if (this.rolNombreCtrl.value == "" || this.lista.length == 0 || this.aplicacion == undefined) {
      this.utilservice.AlertMini('top-end', 'error', 'Debe verificar los campos', 3000)
      return false
    }
    this.xAPI = {} as IAPICore
    this.xAPI.funcion = environment.functions.INSERTAR_ROL_DEFINICION
    this.xAPI.parametros = ''
    this.xAPI.valores = JSON.stringify(this.Rol)
    this.apiService.Ejecutar(this.xAPI).subscribe(
      data => {
        this.insertBach(data.msj, 0)
      },
      error => {

      }
    )

  }


  insertBach(idrol, posicion) {

    let data = {
      "aplicacion": parseInt(this.aplicacion),
      "rol": idrol,
      "modulo": parseInt(this.lista[posicion].idmod),
      "menu": parseInt(this.lista[posicion].idmenu),
      "accion": parseInt(this.lista[posicion].accid),
      "estatus": 1
    }
    this.xAPI = {} as IAPICore
    this.xAPI.funcion = environment.functions.INSERTAR_ROL_DETALLES
    this.xAPI.parametros = ''
    this.xAPI.valores = JSON.stringify(data)

    this.apiService.Ejecutar(this.xAPI).subscribe(
      data => {
        posicion++
        if (posicion > this.lista.length - 1) {
          this.utilservice.AlertMini('top-end', 'success', 'Finalizo con éxito', 3000)
          this.lista = []
          this.rowData = []
          this.aplicacionCtrl.setValue(undefined)
          this.rolDescripcionCtrl.setValue('')
          this.rolNombreCtrl.setValue('')
          this.xmoduloCtrl.setValue('')
          this.dataModulo = []
          this.menuCtrl.setValue('')
          this.datamenu = []
          this.xaccionCtrl.setValue('')
          this.rowDataAcc = []
          this.listarRoles()
          this.active = 1
        } else {
          this.insertBach(idrol, posicion)
        }


      },
      error => {
        console.error('Data: ', error)

      }
    )
  }


  editarRol(row) {
    this.xAPI = {} as IAPICore
    this.xAPI.funcion = environment.functions.EDITAR_ROL
    this.xAPI.parametros = row.idrol
    this.xAPI.valores = ''
    this.rowData = []
    this.apiService.Ejecutar(this.xAPI).subscribe(
      data => {
        let idAPP = ""
        console.log(data)

        this.registrar = 'Editar rol'
        this.rowData = data.Cuerpo.map(e => {
          this.rolDescripcionCtrl.setValue(e.observacion)
          this.rolNombreCtrl.setValue(e.rol)
          idAPP = e.idapp
          e.idmod = e.idmod
          e.modulo = e.modulo
          e.idmenu = e.idmenu
          e.menu = e.menu
          e.accid = e.accid
          e.accion = e.accion
          return e
        })

        this.lista = this.rowData
        this.blApp = false
        this.aplicacionCtrl.setValue(idAPP);
        this.xaplicacionCtrl.setValue(this.lstAplicaciones.find(item => item.id == idAPP)?.name)
        this.selModulo(idAPP)
        this.active = 2
      },
      (error) => {
        console.log(error)
      }
    )


  }

  eliminarRol() {

  }

}